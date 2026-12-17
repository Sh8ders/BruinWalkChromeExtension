/*
  UCLA BruinWalk Ratings - Easy Access
  Shared code for the content scripts: looks professors up on BruinWalk and
  adds the rating button + hover popup next to instructor names.

  Originally by Robert Ursua and Preetham (https://github.com/preethamrn).
  Rewritten in 2026 for the current BruinWalk site, the UCLA class search
  (which now renders inside a shadow DOM) and Firefox.
*/

var BruinWalk = (function () {
  "use strict";

  var BASE = "https://www.bruinwalk.com";
  var NOT_INSTRUCTORS = ["ta", "the staff", "staff", "instructor s", "instructors", "tba", "cancelled", "no instructor", "no instructors"];

  // ---------- small helpers ----------

  function normalize(s) {
    return String(s || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/[^a-z]+/g, " ").trim();
  }

  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }

  function parseScore(text) {
    var n = parseFloat(String(text || "").replace(/[^0-9.]/g, ""));
    return isNaN(n) ? null : n;
  }

  // "COM SCI", "0051A M" -> "com-sci-m51a" (BruinWalk's course slug format)
  function courseSlug(subject, catalog) {
    if (!subject || !catalog) return null;
    var subj = subject.trim().toLowerCase().replace(/[&\s]+/g, "-");
    var num = catalog.trim().replace(/^0+/, "");
    var parts = num.split(/\s+/);
    if (parts.length > 1) num = parts[parts.length - 1] + parts[0]; // "51A M" -> "M51A"
    return (subj + "-" + num).toLowerCase();
  }

  // "Eggert, P." -> {last: "eggert", first: "p"}; null for TA / The Staff / headers
  function parseUclaName(name) {
    var n = normalize(name);
    if (!n || NOT_INSTRUCTORS.indexOf(n) !== -1) return null;
    var comma = name.indexOf(",");
    if (comma !== -1) {
      return { last: normalize(name.slice(0, comma)), first: normalize(name.slice(comma + 1)) };
    }
    // UCLA always writes "Last, F."; without a comma the whole thing is a last name
    return { last: n, first: "" };
  }

  // Does BruinWalk's "Paul R Eggert" match UCLA's "Eggert, P."?
  function nameMatches(bwName, ucla, needInitial) {
    var tokens = normalize(bwName).split(" ");
    var last = ucla.last.split(" ");
    var found = false;
    for (var i = tokens.length > 1 ? 1 : 0; i + last.length <= tokens.length && !found; i++) {
      found = last.every(function (t, k) { return tokens[i + k] === t; });
    }
    if (!found && last.length > 1) {
      // BruinWalk sometimes stores compound last names as one word
      found = tokens.slice(1).join("").indexOf(last.join("")) !== -1;
    }
    if (!found) return false;
    if (!needInitial || !ucla.first) return true;
    return tokens[0].charAt(0) === ucla.first.charAt(0);
  }

  // How many of UCLA's initials ("P.R.") line up with BruinWalk's first/middle names ("Paul R")
  function initialScore(bwName, ucla) {
    var tokens = normalize(bwName).split(" ");
    var initials = ucla.first ? ucla.first.split(" ").map(function (t) { return t.charAt(0); }) : [];
    if (initials.length === 1 && ucla.first.length > 1) initials = [ucla.first.charAt(0)]; // full first name given
    var score = 0;
    for (var i = 0; i < initials.length && i < tokens.length - 1; i++) {
      if (tokens[i].charAt(0) === initials[i]) score++;
    }
    return score;
  }

  // Keeps only the candidates whose initials fit best
  function bestByInitials(cands, ucla) {
    var best = -1, out = [];
    cands.forEach(function (c) {
      var sc = initialScore(c.name, ucla);
      if (sc > best) { best = sc; out = [c]; } else if (sc === best) out.push(c);
    });
    return out;
  }

  // ---------- talking to BruinWalk (through background.js) ----------

  function fetchDoc(path) {
    return new Promise(function (resolve) {
      chrome.runtime.sendMessage({ action: "bruinwalk-get", url: BASE + path }, function (res) {
        if (chrome.runtime.lastError || !res || !res.ok) {
          resolve(res && res.status === 404 ? { notFound: true } : null);
          return;
        }
        resolve({ doc: new DOMParser().parseFromString(res.text, "text/html") });
      });
    });
  }

  function searchPath(name) {
    return "/search/?category=professors&q=" + encodeURIComponent(name);
  }

  function pageCount(doc) {
    var pag = doc.querySelector(".paginator");
    var m = pag && pag.textContent.match(/(\d+)\s+of\s+(\d+)/);
    return m ? parseInt(m[2], 10) : 1;
  }

  // Fetches page 1 of a paginated BruinWalk list, then pages 2..max in parallel.
  function fetchPages(path, maxPages) {
    var sep = path.indexOf("?") === -1 ? "?" : "&";
    return fetchDoc(path).then(function (first) {
      if (!first || !first.doc) return first && first.notFound ? [] : null;
      var total = Math.min(pageCount(first.doc), maxPages);
      var rest = [];
      for (var p = 2; p <= total; p++) rest.push(fetchDoc(path + sep + "page=" + p));
      return Promise.all(rest).then(function (docs) {
        return [first.doc].concat(docs.filter(function (d) { return d && d.doc; }).map(function (d) { return d.doc; }));
      });
    });
  }

  function profPathOf(href) {
    var m = String(href || "").match(/^\/professors\/[^\/]+\//);
    return m ? m[0] : null;
  }

  var courseListCache = {};

  // Everyone BruinWalk lists for a course: [{name, path, coursePath, courseRating}]
  function courseProfessors(course) {
    if (!courseListCache[course]) {
      courseListCache[course] = fetchPages("/classes/" + course + "/", 10).then(function (docs) {
        if (!docs) return null;
        var list = [];
        docs.forEach(function (doc) {
          Array.prototype.forEach.call(doc.querySelectorAll(".aggregate-card"), function (card) {
            var a = card.querySelector(".card-heading h2 a") || card.querySelector("h2 a");
            if (!a || !profPathOf(a.getAttribute("href"))) return;
            var badge = card.querySelector(".overall-rating-badge");
            list.push({
              name: a.textContent.trim(),
              path: profPathOf(a.getAttribute("href")),
              coursePath: a.getAttribute("href"),
              courseRating: parseScore(badge && badge.textContent)
            });
          });
        });
        return list;
      });
    }
    return courseListCache[course];
  }

  function parseSearchCards(doc) {
    return Array.prototype.map.call(doc.querySelectorAll(".result-card"), function (card) {
      var link = card.querySelector("a.professor-name");
      if (!link || !profPathOf(link.getAttribute("href"))) return null;
      return {
        name: link.textContent.trim(),
        path: profPathOf(link.getAttribute("href")),
        courses: Array.prototype.map.call(card.querySelectorAll(".subresult-card"), function (sub) {
          var a = sub.querySelector("a.class-id");
          var b = sub.querySelector(".rating b");
          return a && { path: a.getAttribute("href"), code: a.textContent.trim(), rating: parseScore(b && b.textContent) };
        }).filter(Boolean)
      };
    }).filter(Boolean);
  }

  // Professor search results matching `ucla`, reading up to 3 result pages
  // (BruinWalk ignores initials, so common surnames spill past page 1).
  function searchProfessors(name, ucla) {
    var found = [];
    function page(n) {
      return fetchDoc(searchPath(name) + (n > 1 ? "&page=" + n : "")).then(function (r) {
        if (!r || !r.doc) return n === 1 ? null : found;
        found = found.concat(parseSearchCards(r.doc).filter(function (p) { return nameMatches(p.name, ucla, true); }));
        if (found.length || n >= Math.min(3, pageCount(r.doc))) return found;
        return page(n + 1);
      });
    }
    return page(1);
  }

  var profCache = {};

  // Resolves to {found: true, confirmed, name, path, course: {path, rating}|null, ratings}
  // or {found: false} or {error: true}.
  // `confirmed` means BruinWalk lists this professor for this exact course.
  function findProfessor(name, course) {
    var key = name + "|" + (course || "");
    if (profCache[key]) return profCache[key];
    var ucla = parseUclaName(name);

    var byCourse = course ? courseProfessors(course) : Promise.resolve(null);
    profCache[key] = byCourse.then(function (list) {
      var strict = bestByInitials((list || []).filter(function (p) { return nameMatches(p.name, ucla, true); }), ucla);
      if (strict.length === 1) {
        var p = strict[0];
        return { found: true, confirmed: true, name: p.name, path: p.path, course: { path: p.coursePath, rating: p.courseRating } };
      }
      // Not listed for this course (or ambiguous): fall back to the name search
      return searchProfessors(name, ucla).then(function (results) {
        if (!results) return list ? { found: false } : { error: true };
        var hits = bestByInitials(results, ucla);
        if (strict.length > 1) {
          // several same-initial professors taught this course: prefer one the search agrees on
          var paths = strict.map(function (p) { return p.path; });
          var both = hits.filter(function (h) { return paths.indexOf(h.path) !== -1; })[0];
          var s = both ? strict[paths.indexOf(both.path)] : strict[0];
          return { found: true, confirmed: !!both, name: s.name, path: s.path, course: { path: s.coursePath, rating: s.courseRating } };
        }
        if (!hits.length) return { found: false };
        var h = hits[0];
        var c = course && h.courses.filter(function (x) { return x.path.slice(-course.length - 2) === "/" + course + "/"; })[0];
        return { found: true, confirmed: !!c, name: h.name, path: h.path, course: c ? { path: c.path, rating: c.rating } : null };
      });
    }).then(function (prof) {
      if (!prof.found) return prof;
      prof.path = prof.path.replace(/\/?$/, "/");
      return loadRatings(prof).then(function (ratings) {
        prof.ratings = ratings;
        prof.rating = ratings ? ratings.overall : null;
        // A name-only guess with no ratings isn't worth showing; link to the search instead
        if (!prof.confirmed && prof.rating == null && !(ratings && ratings.metrics.length)) return { found: false };
        return prof;
      });
    });
    return profCache[key];
  }

  var detailCache = {};

  function parseRatingsDoc(doc) {
    var overall = doc.querySelector(".overall-score");
    var users = (doc.querySelector(".overall-text") || {}).textContent || "";
    var m = users.match(/([0-9,]+)\s+User/i);
    var metrics = Array.prototype.map.call(doc.querySelectorAll(".ind-rating"), function (row) {
      var metric = row.querySelector(".metric");
      var value = row.querySelector(".value");
      if (!metric || !value) return null;
      return { label: (metric.firstChild || metric).textContent.trim(), value: parseScore(value.textContent) };
    }).filter(function (m, i, all) {
      // course pages repeat the ratings block (desktop + mobile layouts)
      return m && all.findIndex(function (x) { return x && x.label === m.label; }) === i;
    });
    return { overall: parseScore(overall && overall.textContent), users: m ? m[1] : null, metrics: metrics };
  }

  // The professor's overall rating as shown on their BruinWalk search card
  function searchCardRating(prof) {
    return fetchDoc(searchPath(prof.name)).then(function (r) {
      if (!r || !r.doc) return null;
      var hit = Array.prototype.filter.call(r.doc.querySelectorAll(".result-card"), function (card) {
        var a = card.querySelector("a.professor-name");
        return a && profPathOf(a.getAttribute("href")) === prof.path;
      })[0];
      var b = hit && hit.querySelector(".rating-container .rating");
      return parseScore(b && b.textContent);
    });
  }

  // Overall + per-metric ratings from /professors/<slug>/all/.
  // BruinWalk's /all/ page returns a server error for some professors; then the
  // overall rating comes from their search card and the breakdown from this
  // course's page (scope: "course").
  function loadRatings(prof) {
    var key = prof.path;
    if (!detailCache[key]) {
      detailCache[key] = fetchDoc(prof.path + "all/").then(function (r) {
        var parsed = r && r.doc ? parseRatingsDoc(r.doc) : null;
        if (parsed && (parsed.overall != null || parsed.metrics.length)) {
          parsed.scope = "all";
          return parsed;
        }
        var coursePage = prof.course ? fetchDoc(prof.course.path) : Promise.resolve(null);
        return Promise.all([searchCardRating(prof), coursePage]).then(function (res) {
          var course = res[1] && res[1].doc ? parseRatingsDoc(res[1].doc) : null;
          if (res[0] == null && !course) return null;
          return {
            overall: res[0],
            users: course ? course.users : null,
            metrics: course ? course.metrics : [],
            scope: "course"
          };
        });
      });
    }
    return detailCache[key];
  }

  // Grade distribution for this professor + course from /professors/<slug>/<course>/
  function loadGrades(prof, course) {
    if (!course) return Promise.resolve(null);
    var path = prof.course ? prof.course.path : prof.path + course + "/";
    var key = path;
    if (!detailCache[key]) {
      detailCache[key] = fetchDoc(path).then(function (r) {
        if (!r || !r.doc) return null;
        var dists = r.doc.querySelectorAll(".dist-display[data-quarter]");
        if (!dists.length) return null;
        var latest = dists[0];
        var labels = Array.prototype.map.call(latest.querySelectorAll(".x-label"), function (x) { return x.textContent.trim(); })
          .filter(function (t) { return t; });
        var bars = Array.prototype.map.call(latest.querySelectorAll(".bar-fill"), function (b) { return parseScore(b.getAttribute("title")) || 0; });
        if (!bars.length) return null;
        return { quarter: latest.getAttribute("data-quarter"), quarters: dists.length, labels: labels, bars: bars };
      });
    }
    return detailCache[key];
  }

  // ---------- UI ----------

  var CSS = [
    ".bw-inst{position:relative;margin:0 0 2px 0;min-height:18px;}",
    ".bw-wrap{position:relative;display:inline-block;margin-left:5px;vertical-align:baseline;}",
    ".bw-btn{display:inline-block;min-width:26px;padding:0 4px;border-radius:2px;background:#3496E1;color:#fff !important;",
    "  font:700 12px/16px Arial,Helvetica,sans-serif;text-align:center;text-decoration:none !important;cursor:pointer;}",
    ".bw-btn:hover{filter:brightness(1.12);}",
    ".bw-btn.bw-good{background:#03BC35;}",
    ".bw-btn.bw-bad{background:#B20011;}",
    ".bw-btn.bw-none{background:#8A8A8A;}",
    ".bw-btn.bw-loading{background:#B9D7EF;}",
    ".bw-pop{display:none;position:absolute;z-index:2147483000;top:100%;right:0;margin-top:3px;width:230px;",
    "  background:#fff;color:#222;border:1px solid #c8c8c8;border-radius:4px;box-shadow:0 4px 14px rgba(0,0,0,.22);",
    "  font:12px/1.35 Arial,Helvetica,sans-serif;text-align:left;white-space:normal;}",
    ".bw-wrap:hover .bw-pop,.bw-wrap.bw-open .bw-pop{display:block;}",
    ".bw-pop-title{background:#3496E1;color:#fff;padding:5px 7px;border-radius:3px 3px 0 0;font-weight:700;}",
    ".bw-pop-body{padding:6px 7px;}",
    ".bw-pop table{width:100%;border-collapse:collapse;margin:0;}",
    ".bw-pop td{padding:2px 3px;border:0;font-size:12px;}",
    ".bw-pop tr:nth-child(even) td{background:#EAEAEA;}",
    ".bw-pop td.bw-num{text-align:right;font-weight:700;}",
    ".bw-grades{margin-top:7px;}",
    ".bw-grades-title{font-weight:700;margin-bottom:3px;}",
    ".bw-chart{display:flex;align-items:flex-end;height:40px;gap:2px;}",
    ".bw-chart div{flex:1;background:#3496E1;min-height:1px;}",
    ".bw-chart-labels{display:flex;gap:2px;font-size:9px;color:#555;}",
    ".bw-chart-labels span{flex:1;text-align:center;}",
    ".bw-muted{color:#777;font-size:11px;}",
    ".bw-warn{background:#FFF4CE;color:#6B5200;padding:4px 7px;font-size:11px;}",
    ".bw-foot{padding:4px 7px 6px;color:#777;font-size:10px;border-top:1px solid #eee;}"
  ].join("\n");

  function ensureStyles(root) {
    if (!root || root.querySelector("style[data-bruinwalk]")) return;
    var style = el("style");
    style.setAttribute("data-bruinwalk", "1");
    style.textContent = CSS;
    (root.head || root).appendChild(style);
  }

  // Splits an instructor cell into one name per line (names are separated by <p> or <br>)
  function cellNames(cell) {
    var copy = cell.cloneNode(true);
    Array.prototype.forEach.call(copy.querySelectorAll("button, .screenReaderOnly"), function (b) { b.remove(); });
    Array.prototype.forEach.call(copy.querySelectorAll("br"), function (b) { b.replaceWith("\n"); });
    Array.prototype.forEach.call(copy.querySelectorAll("p, div, li"), function (b) { b.append("\n"); });
    return copy.textContent.split("\n").map(function (s) { return s.replace(/\s+/g, " ").trim(); }).filter(Boolean);
  }

  function scoreClass(score) {
    if (score == null) return "bw-none";
    if (score < 2) return "bw-bad";
    if (score > 3.5) return "bw-good";
    return "";
  }

  function fmt(score) {
    return score == null ? "N/A" : score.toFixed(1);
  }

  // Adds rating buttons to an instructor cell. `course` is a BruinWalk course slug or null.
  // With requireComma, the cell is only touched if it holds a "Last, F." style name
  // (for pages where the instructor column can't be told apart from other cells).
  function decorate(cell, course, requireComma) {
    if (!cell || cell.getAttribute("data-bw-done")) return;
    var names = cellNames(cell);
    if (!names.length || !names.some(parseUclaName)) return; // header cells, "TA", "The Staff"
    if (requireComma && !names.some(function (n) { return n.indexOf(",") !== -1; })) return;
    cell.setAttribute("data-bw-done", "1");
    while (cell.firstChild) cell.removeChild(cell.firstChild);
    names.forEach(function (name) {
      var p = el("p", "bw-inst", name);
      p.title = name;
      if (parseUclaName(name)) p.appendChild(makeButton(name, course));
      cell.appendChild(p);
    });
  }

  // Looks professors up only when their row is on (or near) the screen, so a
  // department with hundreds of sections doesn't fire hundreds of requests at once.
  var pending = typeof WeakMap === "function" ? new WeakMap() : null;
  var io = typeof IntersectionObserver === "function" && pending ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      var cb = pending.get(e.target);
      pending.delete(e.target);
      if (cb) cb();
    });
  }, { rootMargin: "800px 0px" }) : null;

  function whenVisible(node, cb) {
    if (!io) { cb(); return; }
    pending.set(node, cb);
    io.observe(node);
  }

  function makeButton(name, course) {
    var wrap = el("span", "bw-wrap");
    var btn = el("a", "bw-btn bw-loading", "…");
    btn.href = BASE + searchPath(name);
    btn.target = "_blank";
    btn.rel = "noopener noreferrer";
    btn.title = "BruinWalk rating for " + name;
    var pop = el("div", "bw-pop");
    wrap.appendChild(btn);
    wrap.appendChild(pop);

    var lookup = new Promise(function (resolve) {
      whenVisible(wrap, function () { findProfessor(name, course).then(resolve); });
    });
    lookup.then(function (prof) {
      if (prof.error) {
        btn.className = "bw-btn bw-none";
        btn.textContent = "?";
        btn.title = "Couldn't reach BruinWalk. Click to search there.";
        return;
      }
      if (!prof.found) {
        btn.className = "bw-btn bw-none";
        btn.textContent = "N/A";
        return;
      }
      btn.className = "bw-btn " + scoreClass(prof.rating);
      btn.textContent = fmt(prof.rating);
      btn.href = BASE + (prof.course ? prof.course.path : prof.path);
      btn.title = prof.name + " on BruinWalk" + (prof.confirmed ? "" : " (possible match)");
    });

    var filled = false;
    function fill() {
      if (filled) return;
      filled = true;
      pop.appendChild(el("div", "bw-pop-title", "BruinWalk"));
      var body = el("div", "bw-pop-body", "Loading…");
      pop.appendChild(body);
      lookup.then(function (prof) {
        if (prof.error) { body.textContent = "Couldn't reach BruinWalk. Click the button to search there."; return; }
        if (!prof.found) {
          body.textContent = "This professor can't be found on BruinWalk. Click the button to see search results.";
          return;
        }
        pop.firstChild.textContent = "BruinWalk: " + prof.name;
        if (!prof.confirmed) {
          pop.insertBefore(el("div", "bw-warn", course
            ? "Possible match: BruinWalk doesn't list this professor for this course."
            : "Possible match based on name only."), body);
        }
        return Promise.all([loadRatings(prof), loadGrades(prof, course)]).then(function (res) {
          renderDetails(body, prof, res[0], res[1], course);
        });
      });
      pop.appendChild(el("div", "bw-foot", "Click the button to open BruinWalk"));
    }
    wrap.addEventListener("mouseenter", fill);
    btn.addEventListener("focus", function () { fill(); wrap.classList.add("bw-open"); });
    btn.addEventListener("blur", function () { wrap.classList.remove("bw-open"); });
    return wrap;
  }

  function renderDetails(body, prof, ratings, grades, course) {
    while (body.firstChild) body.removeChild(body.firstChild);
    var table = el("table");
    function row(label, value) {
      var tr = el("tr");
      tr.appendChild(el("td", null, label));
      tr.appendChild(el("td", "bw-num", value));
      table.appendChild(tr);
    }
    if (ratings && (ratings.overall != null || ratings.metrics.length)) {
      row("Overall", fmt(ratings.overall));
      if (prof.course && prof.course.rating != null) row("This course", fmt(prof.course.rating));
      ratings.metrics.forEach(function (m) { row(m.label + (ratings.scope === "course" ? " (this course)" : ""), fmt(m.value)); });
      body.appendChild(table);
      if (ratings.users) {
        body.appendChild(el("div", "bw-muted", "Based on " + ratings.users + " ratings" + (ratings.scope === "course" ? " for this course" : "")));
      }
    } else {
      body.appendChild(el("div", "bw-muted", "No ratings recorded"));
    }

    var g = el("div", "bw-grades");
    if (grades) {
      g.appendChild(el("div", "bw-grades-title", "Grades in this course, " + grades.quarter));
      var max = Math.max.apply(null, grades.bars.concat([0.0001]));
      var chart = el("div", "bw-chart");
      var labels = el("div", "bw-chart-labels");
      grades.bars.forEach(function (v, i) {
        var bar = el("div");
        bar.style.height = Math.round(v / max * 100) + "%";
        bar.title = (grades.labels[i] || "") + ": " + v + "%";
        chart.appendChild(bar);
        labels.appendChild(el("span", null, grades.labels[i] || ""));
      });
      g.appendChild(chart);
      g.appendChild(labels);
      if (grades.quarters > 1) g.appendChild(el("div", "bw-muted", "Most recent of " + grades.quarters + " quarters on BruinWalk"));
    } else if (course) {
      g.appendChild(el("div", "bw-muted", "No grades recorded for this course"));
    }
    body.appendChild(g);
  }

  // Runs `scan` now and whenever `root` (a document or shadow root) changes, debounced.
  var observed = typeof WeakSet === "function" ? new WeakSet() : null;
  function watch(root, scan) {
    if (!root || (observed && observed.has(root))) return;
    if (observed) observed.add(root);
    var timer = null;
    new MutationObserver(function () {
      if (timer) clearTimeout(timer);
      timer = setTimeout(scan, 250);
    }).observe(root, { childList: true, subtree: true });
  }

  return {
    courseSlug: courseSlug,
    parseUclaName: parseUclaName,
    nameMatches: nameMatches,
    findProfessor: findProfessor,
    loadRatings: loadRatings,
    loadGrades: loadGrades,
    ensureStyles: ensureStyles,
    decorate: decorate,
    watch: watch
  };
})();
