/*
  UCLA BruinWalk Ratings - Easy Access
  Content script for be.my.ucla.edu (class planner / study list / class search
  inside MyUCLA).

  These pages need a UCLA login, so the selectors below follow the 2024 page
  structure (they could not be tested live while porting).
*/

(function () {
  "use strict";

  // "Lec 1: COM SCI 31" -> "com-sci-31"
  function courseFromClassName(text) {
    if (!text) return null;
    var part = text.indexOf(":") !== -1 ? text.split(":")[1] : text;
    var tokens = part.trim().split(/\s+/);
    if (tokens.length < 2) return null;
    var num = tokens.pop();
    return BruinWalk.courseSlug(tokens.join(" "), num);
  }

  // Class planner and study list: .courseItem blocks
  function scanPlanner(root) {
    var studyList = location.href.indexOf("studylist") !== -1;
    Array.prototype.forEach.call(root.querySelectorAll(".courseItem"), function (item) {
      var cls = "planEnrolled";
      if (!studyList) {
        ["Class", "Alternate", "Enrolled"].some(function (kind) {
          if (item.classList.contains("item" + kind)) { cls = "plan" + kind; return true; }
          return false;
        });
      }
      var plan = item.querySelector("." + cls + "[data-classname]") || item.querySelector("[data-classname]");
      if (!plan) return;
      var course = courseFromClassName(plan.getAttribute("data-classname"));
      var table = plan.parentElement && plan.parentElement.firstElementChild;
      if (!table) return;
      Array.prototype.forEach.call(table.querySelectorAll("td.hide-small:not(.centerColumn)"), function (cell) {
        BruinWalk.decorate(cell, course, true);
      });
    });
  }

  // Class search results inside MyUCLA: .ClassSearchList.search_results .data_row
  function scanSearch(root) {
    Array.prototype.forEach.call(root.querySelectorAll(".ClassSearchList.search_results .data_row"), function (row) {
      var course = null;
      try {
        // the course header link above the rows has onclick="...('term','id','x','COM SCI','0031',...)"
        var header = row.parentElement.previousElementSibling;
        var link = header && header.querySelector("[onclick]");
        var quoted = (link ? link.getAttribute("onclick") : "").match(/"([^"]*)"/g) || [];
        quoted = quoted.map(function (q) { return q.slice(1, -1); });
        if (quoted.length >= 5) course = BruinWalk.courseSlug(quoted[3], quoted[4]);
      } catch (e) { course = null; }
      var cell = row.querySelector(".instructorColumn") || row.lastElementChild;
      BruinWalk.decorate(cell, course, !row.querySelector(".instructorColumn"));
    });
  }

  function scan() {
    BruinWalk.ensureStyles(document);
    scanPlanner(document);
    scanSearch(document);
  }

  BruinWalk.watch(document, scan);
  scan();
})();
