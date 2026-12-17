/*
  UCLA BruinWalk Ratings - Easy Access
  Content script for sa.ucla.edu (Schedule of Classes).

  The class search now renders inside <ucla-sa-soc-app>'s shadow DOM. Each course
  is a .primarySection; every section row (.data_row) has an .instructorColumn,
  and the course code is in a data-poload attribute
  ("term_cd=27W&subj_area_cd=COM+SCI&crs_catlg_no=0031    &...").
*/

(function () {
  "use strict";

  function roots() {
    var list = [document];
    var app = document.querySelector("ucla-sa-soc-app");
    if (app && app.shadowRoot) list.push(app.shadowRoot);
    return list;
  }

  function courseFrom(node) {
    var src = node && node.querySelector("[data-poload]");
    if (!src) return null;
    var q = new URLSearchParams(src.getAttribute("data-poload"));
    return BruinWalk.courseSlug(q.get("subj_area_cd"), q.get("crs_catlg_no"));
  }

  function scan() {
    roots().forEach(function (root) {
      var sections = root.querySelectorAll(".primarySection");
      if (!sections.length) return;
      BruinWalk.ensureStyles(root);
      Array.prototype.forEach.call(sections, function (section) {
        var sectionCourse = courseFrom(section);
        Array.prototype.forEach.call(section.querySelectorAll(".data_row"), function (row) {
          var cell = row.querySelector(".instructorColumn");
          if (cell) BruinWalk.decorate(cell, courseFrom(row) || sectionCourse);
        });
      });
    });
  }

  function start() {
    roots().forEach(function (root) { BruinWalk.watch(root, function () { attachShadow(); scan(); }); });
    scan();
  }

  // <ucla-sa-soc-app> may attach its shadow root after we start
  function attachShadow() {
    var app = document.querySelector("ucla-sa-soc-app");
    if (app && app.shadowRoot) BruinWalk.watch(app.shadowRoot, scan);
  }

  start();
})();
