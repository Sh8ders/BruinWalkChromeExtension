/*
  UCLA BruinWalk Ratings - Easy Access
  Background script: fetches BruinWalk pages for the content scripts, which
  can't make cross-origin requests themselves. Only bruinwalk.com is allowed.
*/

var BRUINWALK = "https://www.bruinwalk.com/";
var CACHE_MS = 30 * 60 * 1000;
var CACHE_MAX = 400;
var cache = new Map(); // url -> {time, promise}

// At most MAX_ACTIVE requests to BruinWalk at a time
var MAX_ACTIVE = 6;
var active = 0;
var waiting = [];

function queued(task) {
  return new Promise(function (resolve, reject) {
    waiting.push(function () {
      active++;
      task().then(resolve, reject).then(done, done);
    });
    pump();
  });
}

function done() {
  active--;
  pump();
}

function pump() {
  while (active < MAX_ACTIVE && waiting.length) waiting.shift()();
}

function getPage(url) {
  var hit = cache.get(url);
  if (hit && Date.now() - hit.time < CACHE_MS) return hit.promise;
  var promise = queued(function () {
    return fetch(url, { credentials: "omit" }).then(function (r) {
      return r.text().then(function (text) {
        return { ok: r.ok, status: r.status, text: text };
      });
    });
  });
  cache.set(url, { time: Date.now(), promise: promise });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  promise.then(function (res) { if (!res.ok) cache.delete(url); }, function () { cache.delete(url); });
  return promise;
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || msg.action !== "bruinwalk-get") return false;
  if (typeof msg.url !== "string" || msg.url.indexOf(BRUINWALK) !== 0) {
    sendResponse({ ok: false, status: 0, error: "Only bruinwalk.com can be fetched" });
    return false;
  }
  getPage(msg.url).then(sendResponse, function (e) {
    sendResponse({ ok: false, status: 0, error: String(e) });
  });
  return true; // keep the message channel open for the async response
});
