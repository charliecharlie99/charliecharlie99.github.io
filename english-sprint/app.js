/* 2个月全英交流冲刺 · 60-Day English Sprint (static OSS edition)
 * Pure front-end: data in data.js, progress in localStorage.
 * Video playback uses the official YouTube IFrame Player API only.
 */
(function () {
  "use strict";

  var DATA = window.SPRINT_DATA || { lessons: [], categories: [], weeklyTasks: [], assessmentItems: [], seedExpressions: [] };
  var LESSONS = DATA.lessons;
  var TOTAL = LESSONS.length || 60;
  var DAY_MS = 86400000;
  var STORE_KEY = "english-sprint-v1";
  var WEEKDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  var CLOZE_COLORS = ["#e8502f", "#0b6e5d", "#d98a16", "#5b5bd6", "#c2185b", "#00838f", "#6d4c41", "#4527a0"];
  var STEPS = [
    { key: "input", label: "精学片段", desc: "看视频 + 逐句听原声，抓大意" },
    { key: "cloze", label: "表达填空", desc: "听原声，把关键表达填出来" },
    { key: "compare", label: "中英对照", desc: "对照中文纠正中式思维" },
    { key: "study", label: "本期精讲", desc: "词汇、短语、俚语、句型全拆解" },
    { key: "cards", label: "闪卡复习", desc: "翻卡回忆，进表达库间隔复习" },
    { key: "speak", label: "口语跟读", desc: "遮住英文自己说，再逐句跟读" },
    { key: "retell", label: "复述", desc: "合上文本复述大意 + 一句看法" }
  ];

  /* ---------------- state ---------------- */
  function todayStr(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function defaultState() {
    return {
      startDate: todayStr(),
      steps: {},        // "lesson:step" -> true
      expr: {},         // id -> {mastery, correct, wrong, dueLesson}
      retell: {},       // lesson -> {text, canGist, canOpinion}
      weekly: {},       // week -> {fluency, comprehension, stuck, note}
      assessment: {},   // key -> true
      settings: { dailyMinutes: 45 },
      activity: {}      // dateStr -> true (any step completed that day)
    };
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      var s = JSON.parse(raw);
      var d = defaultState();
      for (var k in d) if (s[k] === undefined) s[k] = d[k];
      return s;
    } catch (e) { return defaultState(); }
  }
  var state = loadState();
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage full/blocked */ }
  }
  if (!localStorage.getItem(STORE_KEY)) save();

  /* ---------------- derived helpers ---------------- */
  function startDateObj() {
    var p = (state.startDate || todayStr()).split("-");
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function sprintDay() {
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var d = Math.floor((today - startDateObj()) / DAY_MS) + 1;
    return Math.min(TOTAL, Math.max(1, d));
  }
  function sprintFinished() {
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.floor((today - startDateObj()) / DAY_MS) + 1 > TOTAL;
  }
  function dateOfDay(day) { return new Date(startDateObj().getTime() + (day - 1) * DAY_MS); }
  function fmtDate(d) { return (d.getMonth() + 1) + "月" + d.getDate() + "日"; }
  function fmtTime(sec) {
    var s = Math.max(0, Math.floor(sec || 0));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }
  function lessonByN(n) { return LESSONS[n - 1]; }
  function stepDone(n, key) { return !!state.steps[n + ":" + key]; }
  function lessonFrac(n) {
    var c = 0;
    STEPS.forEach(function (s) { if (stepDone(n, s.key)) c++; });
    return c / STEPS.length;
  }
  function lessonDone(n) { return lessonFrac(n) === 1; }
  function completedLessons() {
    var c = 0;
    LESSONS.forEach(function (l) { if (lessonDone(l.n)) c++; });
    return c;
  }
  function overallFrac() {
    if (!TOTAL) return 0;
    var sum = 0;
    LESSONS.forEach(function (l) { sum += lessonFrac(l.n); });
    return sum / TOTAL;
  }
  function streakDays() {
    // consecutive days (ending today or yesterday) with any completed step
    var streak = 0;
    var d = new Date();
    if (!state.activity[todayStr(d)]) d = new Date(d.getTime() - DAY_MS);
    while (state.activity[todayStr(d)]) {
      streak++;
      d = new Date(d.getTime() - DAY_MS);
    }
    return streak;
  }
  function allExpressions() {
    var list = (DATA.seedExpressions || []).slice();
    LESSONS.forEach(function (l) {
      ["phrases", "vocab", "slang"].forEach(function (kind) {
        (l[kind] || []).forEach(function (it) {
          list.push({ id: it.id, lesson: l.n, kind: it.kind || kind.slice(0, -1), text: it.text, zh: it.zh, example: it.example });
        });
      });
    });
    return list;
  }
  var EXPRESSIONS = allExpressions();
  function unlockedExprs() {
    var cur = sprintDay();
    return EXPRESSIONS.filter(function (e) { return e.lesson === 0 || e.lesson <= cur; });
  }
  function exprState(id) { return state.expr[id]; }
  function isDue(e) {
    var s = exprState(e.id);
    return !s || (s.dueLesson != null && s.dueLesson <= sprintDay());
  }
  function reviewResult(id, remembered) {
    var prev = state.expr[id] || { correct: 0, wrong: 0 };
    var correct = (prev.correct || 0) + (remembered ? 1 : 0);
    var wrong = (prev.wrong || 0) + (remembered ? 0 : 1);
    var mastery = remembered && correct >= 3 ? "mastered" : "reviewing";
    var interval = !remembered ? 1 : correct >= 3 ? 14 : correct === 2 ? 7 : 3;
    state.expr[id] = {
      mastery: mastery, correct: correct, wrong: wrong,
      dueLesson: Math.min(TOTAL, sprintDay() + interval)
    };
    save();
  }

  /* ---------------- DOM utils ---------------- */
  var app = document.getElementById("app");
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function el(html) {
    var t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  function toast(msg) {
    var old = document.querySelector(".toast");
    if (old) old.remove();
    var t = el('<div class="toast" role="status"></div>');
    t.textContent = msg;
    document.body.appendChild(t);
    requestAnimationFrame(function () { t.classList.add("show"); });
    setTimeout(function () { t.classList.remove("show"); setTimeout(function () { t.remove(); }, 300); }, 2600);
  }
  function confetti() {
    var box = document.getElementById("confetti");
    var colors = ["#ff6b4a", "#0e7c7b", "#f5a623", "#ffd166", "#ff8fab"];
    box.innerHTML = "";
    for (var i = 0; i < 60; i++) {
      var p = document.createElement("span");
      p.className = "confetti-piece";
      p.style.left = ((i * 37) % 100) + "%";
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = (((i * 13) % 10) / 10) + "s";
      box.appendChild(p);
    }
    setTimeout(function () { box.innerHTML = ""; }, 3800);
  }
  function starsHtml(n) {
    var out = '<span class="stars" aria-label="难度 ' + n + ' 星">';
    for (var i = 0; i < 5; i++) {
      out += '<svg viewBox="0 0 24 24" class="' + (i < n ? "on" : "") + '"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.4l6.1-.8z"/></svg>';
    }
    return out + "</span>";
  }
  function pbarHtml(frac, label, accent) {
    return '<div class="pbar' + (accent ? " accent" : "") + '" role="progressbar" aria-label="' + esc(label) +
      '" aria-valuenow="' + Math.round(frac * 100) + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' +
      Math.round(frac * 100) + '%"></i></div>';
  }
  function ringHtml(frac, center, sub) {
    var r = 52, c = 2 * Math.PI * r;
    return '<div class="ring" role="img" aria-label="' + esc(sub) + '">' +
      '<svg viewBox="0 0 128 128"><circle cx="64" cy="64" r="' + r + '" fill="none" stroke="var(--border)" stroke-width="12"/>' +
      '<circle cx="64" cy="64" r="' + r + '" fill="none" stroke="var(--accent)" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + c +
      '" stroke-dashoffset="' + (c * (1 - frac)) + '"/></svg>' +
      '<div class="ring-c"><b>' + esc(center) + '</b><span>' + esc(sub) + '</span></div></div>';
  }
  var AUDIO_CHUNKS = {"1": "audio/audio-01.js", "2": "audio/audio-01.js", "3": "audio/audio-02.js", "4": "audio/audio-02.js", "5": "audio/audio-03.js", "6": "audio/audio-03.js", "7": "audio/audio-03.js", "8": "audio/audio-04.js", "9": "audio/audio-04.js", "10": "audio/audio-04.js", "11": "audio/audio-05.js", "12": "audio/audio-05.js", "13": "audio/audio-06.js", "14": "audio/audio-06.js", "15": "audio/audio-07.js", "16": "audio/audio-07.js", "17": "audio/audio-07.js", "18": "audio/audio-08.js", "19": "audio/audio-08.js", "20": "audio/audio-09.js", "21": "audio/audio-09.js", "22": "audio/audio-10.js", "23": "audio/audio-10.js", "24": "audio/audio-11.js", "25": "audio/audio-11.js", "26": "audio/audio-12.js", "27": "audio/audio-12.js", "28": "audio/audio-13.js", "29": "audio/audio-13.js", "30": "audio/audio-14.js", "31": "audio/audio-14.js", "32": "audio/audio-15.js", "33": "audio/audio-15.js", "34": "audio/audio-16.js", "35": "audio/audio-16.js", "36": "audio/audio-16.js", "37": "audio/audio-17.js", "38": "audio/audio-17.js", "39": "audio/audio-17.js", "40": "audio/audio-18.js", "41": "audio/audio-18.js", "42": "audio/audio-19.js", "43": "audio/audio-19.js", "44": "audio/audio-20.js", "45": "audio/audio-20.js", "46": "audio/audio-21.js", "47": "audio/audio-21.js", "48": "audio/audio-22.js", "49": "audio/audio-22.js", "50": "audio/audio-23.js", "51": "audio/audio-23.js", "52": "audio/audio-24.js", "53": "audio/audio-24.js", "54": "audio/audio-25.js", "55": "audio/audio-25.js", "56": "audio/audio-26.js", "57": "audio/audio-26.js", "58": "audio/audio-27.js", "59": "audio/audio-28.js", "60": "audio/audio-28.js"};
  var chunkPromises = {};
  var blobCache = { lesson: 0, urls: [] };
  function pad2(n) { return String(n).padStart(2, "0"); }
  function thumbUrl(l) {
    return (window.SPRINT_THUMBS && SPRINT_THUMBS[l.n]) || "";
  }
  var thumbsPromise = null;
  function ensureThumbs() {
    if (window.SPRINT_THUMBS) return Promise.resolve();
    if (!thumbsPromise) {
      thumbsPromise = new Promise(function (resolve) {
        var s = document.createElement("script");
        s.src = "thumbs.js?v=5";
        s.onload = function () { route(); resolve(); };
        s.onerror = function () { thumbsPromise = null; resolve(); };
        document.head.appendChild(s);
      });
    }
    return thumbsPromise;
  }
  function ensureLessonAudio(n) {
    if (window.SPRINT_AUDIO && SPRINT_AUDIO["l" + pad2(n)]) return Promise.resolve();
    var path = AUDIO_CHUNKS[n];
    if (!path) return Promise.reject(new Error("no chunk for lesson " + n));
    if (!chunkPromises[path]) {
      chunkPromises[path] = new Promise(function (resolve, reject) {
        var s = document.createElement("script");
        s.src = path + "?v=5";
        s.onload = resolve;
        s.onerror = function () { delete chunkPromises[path]; reject(new Error("chunk load failed")); };
        document.head.appendChild(s);
      });
    }
    return chunkPromises[path];
  }
  function clipBlobUrl(n, idx) {
    if (blobCache.lesson !== n) {
      blobCache.urls.forEach(function (u) { if (u) URL.revokeObjectURL(u); });
      blobCache = { lesson: n, urls: [] };
    }
    if (!blobCache.urls[idx]) {
      var b64 = SPRINT_AUDIO["l" + pad2(n)][idx];
      var bin = atob(b64);
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      blobCache.urls[idx] = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
    }
    return blobCache.urls[idx];
  }
  function normalizeAnswer(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  }
  var PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  var PAUSE_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';

  function toggleStep(n, key) {
    var wasDone = lessonDone(n);
    var k = n + ":" + key;
    if (state.steps[k]) delete state.steps[k]; else state.steps[k] = true;
    if (state.steps[k]) state.activity[todayStr()] = true;
    save();
    if (!wasDone && lessonDone(n)) {
      confetti();
      toast("Day " + n + " 整课完成，太棒了！");
    }
  }

  /* ---------------- YouTube player (IFrame API) ---------------- */
  var YT = {
    apiReady: false,
    apiLoading: false,
    apiFailed: false,
    player: null,
    playerReady: false,
    pendingLesson: null,
    pollTimer: null,
    current: null,       // {lesson, idx, start, end}
    queue: null,         // array of sentence indices for sequence play
    speed: 1,
    loop: false,
    onStateChange: null  // UI refresh callback
  };

  function destroyPlayer() {
    stopSentence(true);
    blobCache.urls.forEach(function (u) { if (u) URL.revokeObjectURL(u); });
    blobCache = { lesson: 0, urls: [] };
  }

  /* Local-clip engine: base64 chunks lazy-loaded per lesson, decoded to Blob URLs */
  var localAudio = null;
  var audioUnlocked = false;
  function unlockAudio() {
    if (audioUnlocked) return;
    try {
      if (!localAudio) localAudio = new Audio();
      localAudio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
      var p = localAudio.play();
      if (p && p.then) p.then(function () { audioUnlocked = true; }).catch(function () {});
    } catch (e) {}
  }
  function playLocalClip(lesson, idx) {
    var url;
    try { url = clipBlobUrl(lesson.n, idx); } catch (e) { return false; }
    if (YT.current && YT.current.lesson === lesson.n && YT.current.idx === idx && !YT.queue) {
      stopSentence(false);
      return true;
    }
    YT.current = { lesson: lesson.n, idx: idx, start: lesson.sentences[idx].start, end: lesson.sentences[idx].end };
    if (!localAudio) localAudio = new Audio();
    localAudio.src = url;
    localAudio.playbackRate = YT.speed;
    localAudio.loop = YT.loop;
    localAudio.onended = function () {
      if (localAudio.loop) return;
      if (YT.queue && YT.queue.length) {
        var next = YT.queue.shift();
        playLocalClip(lesson, next);
      } else {
        stopSentence(true);
      }
    };
    var p = localAudio.play();
    if (p && p.catch) p.catch(function () { stopSentence(true); toast("没播出来：关掉手机静音开关，或用 Safari 打开再试"); });
    highlightSentence(idx);
    if (YT.onStateChange) YT.onStateChange();
    return true;
  }

  function playSentence(lesson, idx) {
    var s = lesson.sentences[idx];
    if (!s) return;
    if (YT.current && YT.current.lesson === lesson.n && YT.current.idx === idx && !YT.queue) {
      stopSentence(false);
      return;
    }
    YT.queue = null;
    unlockAudio();
    if (window.SPRINT_AUDIO && SPRINT_AUDIO["l" + pad2(lesson.n)]) { playLocalClip(lesson, idx); return; }
    ensureLessonAudio(lesson.n).then(function () {
      playLocalClip(lesson, idx);
    }).catch(function () { toast("音频加载失败，检查网络后重试"); });
  }
  function playSequence(lesson) {
    if (YT.queue) { stopSentence(false); return; }
    unlockAudio();
    ensureLessonAudio(lesson.n).then(function () {
      YT.queue = lesson.sentences.map(function (_, i) { return i; });
      var first = YT.queue.shift();
      playLocalClip(lesson, first);
      if (YT.onStateChange) YT.onStateChange();
    }).catch(function () { toast("音频加载失败，检查网络后重试"); });
  }
  function stopSentence(ended) {
    YT.current = null;
    YT.queue = null;
    if (localAudio) { try { localAudio.pause(); } catch (e) {} }
    highlightSentence(-1);
    if (YT.onStateChange) YT.onStateChange();
  }
  function highlightSentence(idx) {
    document.querySelectorAll("[data-sent-row]").forEach(function (row) {
      row.classList.toggle("live", +row.getAttribute("data-sent-row") === idx);
    });
  }
  function isPlayingIdx(lesson, idx) {
    return !!(YT.current && YT.current.lesson === lesson.n && YT.current.idx === idx);
  }

  /* ---------------- views: home ---------------- */
  function renderTopbar() {
    var box = document.getElementById("topbar-stats");
    var streak = streakDays();
    box.innerHTML =
      '<span class="stat hide-sm">Day <b>' + sprintDay() + '</b>/' + TOTAL + "</span>" +
      '<span class="stat">🔥 <b>' + streak + "</b> 天</span>" +
      '<span class="stat hide-sm">完成 <b>' + Math.round(overallFrac() * 100) + "%</b></span>";
  }

  function stepListHtml(lesson) {
    var items = STEPS.map(function (s, i) {
      var done = stepDone(lesson.n, s.key);
      return '<li class="' + (done ? "done" : "") + '">' +
        '<button type="button" class="step-num' + (done ? " done" : "") + '" data-step-toggle="' + s.key +
        '" aria-pressed="' + done + '" aria-label="' + esc(s.label) + (done ? " 已完成，点击取消" : " 标记完成") + '">' +
        (done ? "✓" : (i + 1)) + "</button>" +
        '<div class="step-txt"><b>' + esc(s.label) + "</b><span>" + esc(s.desc) + "</span></div></li>";
    }).join("");
    return '<ul class="step-list">' + items + "</ul>";
  }

  function renderHome() {
    destroyPlayer();
    var day = sprintDay();
    var finished = sprintFinished();
    var lesson = lessonByN(day);
    var prev = day > 1 ? lessonByN(day - 1) : null;
    var prevExprs = prev ? EXPRESSIONS.filter(function (e) { return e.lesson === prev.n; }) : [];
    var mastered = 0, reviewing = 0;
    Object.keys(state.expr).forEach(function (id) {
      if (state.expr[id].mastery === "mastered") mastered++;
      else if (state.expr[id].mastery === "reviewing") reviewing++;
    });
    var unlocked = unlockedExprs().length;
    var due = unlockedExprs().filter(isDue).length;
    var week = Math.min(9, Math.max(1, Math.ceil(day / 7)));
    var lastTest = state.weekly[week] || state.weekly[week - 1];

    var heat = LESSONS.map(function (l) {
      var f = lessonFrac(l.n);
      var cls = f === 1 ? "done" : f > 0 ? "partial" : "";
      if (l.n === day && !finished) cls += " today";
      return '<button type="button" class="' + cls + '" data-open-lesson="' + l.n +
        '" aria-label="Day ' + l.n + " " + esc(l.title) + "，完成 " + Math.round(f * 100) + '%">' +
        (f === 1 ? "✓" : l.n) + "</button>";
    }).join("");

    var cats = (DATA.categories || []).map(function (c) {
      var inCat = LESSONS.filter(function (l) { return l.category === c.name; });
      var frac = inCat.reduce(function (s, l) { return s + lessonFrac(l.n); }, 0) / Math.max(1, inCat.length);
      var done = inCat.filter(function (l) { return lessonDone(l.n); }).length;
      return '<div class="cat"><b>' + esc(c.name) + "</b>" + pbarHtml(frac, c.name + "进度") +
        "<span>" + done + "/" + inCat.length + " 课</span></div>";
    }).join("");

    var html =
      '<section class="card" aria-label="学习进度"><div class="hero">' +
        ringHtml(overallFrac(), Math.round(overallFrac() * 100) + "%", completedLessons() + "/" + TOTAL + " 课完成") +
        '<div class="hero-main">' +
          '<p class="streak"><span class="flame" aria-hidden="true">🔥</span>' +
            (streakDays() > 0 ? "连续 " + streakDays() + " 天" : "点燃你的第一天") + "</p>" +
          '<p class="muted small" style="margin:4px 0 0">' +
            (finished ? "60 天冲刺完成，去「我的」做终局自评吧。"
              : "Day " + day + " / " + TOTAL + " · " + fmtDate(dateOfDay(day)) + " " + WEEKDAY[dateOfDay(day).getDay()] +
                " · " + fmtDate(dateOfDay(TOTAL)) + " 收官") + "</p>" +
          '<div class="stat-grid">' +
            '<div class="cell"><b style="color:var(--teal)">' + mastered + '</b><span>已掌握表达</span></div>' +
            '<div class="cell"><b style="color:var(--amber)">' + reviewing + '</b><span>复习中</span></div>' +
            '<div class="cell"><b>' + unlocked + '</b><span>已解锁表达</span></div>' +
          "</div>" +
          (due > 0 ? '<p class="small" style="margin-top:10px">表达库有 <b>' + due + '</b> 条待复习，<a href="#/bank" style="color:var(--teal);font-weight:800">去过一遍 →</a></p>' : "") +
          (lastTest ? '<p class="small muted" style="margin-top:6px">最近周测：流利度 ' + lastTest.fluency + "/10 · 听懂率 " + lastTest.comprehension + "%</p>" : "") +
        "</div></div>" +
        '<div class="heatmap" aria-label="60 天打卡日历">' + heat + "</div>" +
        '<p class="small muted" style="margin-top:8px">60 天日历：绿色 = 整课完成，橙色 = 进行中，红圈 = 今天。点任意一天打开那课。</p>' +
        '<div class="cat-bars">' + cats + "</div>" +
      "</section>";

    if (lesson) {
      html +=
      '<section class="card" aria-label="今日课程"><div class="today-card">' +
        '<img src="' + thumbUrl(lesson) + '" alt="' + esc(lesson.title) + ' 视频封面" loading="lazy" onerror="this.style.display=\'none\'">' +
        '<div style="min-width:0;flex:1">' +
          '<p class="eyebrow">今日课程 · Day ' + lesson.n + " · " + esc(lesson.category) + " · " + esc(lesson.tag) + "</p>" +
          "<h2>" + esc(lesson.title) + "</h2>" +
          '<p class="small muted">' + starsHtml(lesson.stars) + " " + esc(lesson.accent) + " · " +
            esc(lesson.video.creator) + " · " + esc(lesson.segment.label) + "</p>" +
        "</div></div>" +
        '<div class="progress-line">' + pbarHtml(lessonFrac(lesson.n), "本课完成度") +
          '<span class="pct">本课 ' + Math.round(lessonFrac(lesson.n) * 100) + "%</span></div>" +
        '<button type="button" class="btn primary block" style="margin-top:12px" data-open-lesson="' + lesson.n + '">▶ 打开这一课（视频 + 逐句练习）</button>' +
        '<h3 style="margin-top:18px">今日七步 · 约 ' + (state.settings.dailyMinutes || 45) + " 分钟</h3>" +
        '<p class="guide">输入→填空→对照→精讲→闪卡→开口→复述，永远不要只做容易的部分。点数字可以打卡。</p>' +
        stepListHtml(lesson) +
      "</section>";
    }

    if (prev && prevExprs.length) {
      html +=
      '<section class="card" aria-label="次日复习三问"><h3>↩ 次日复习三问 · 第 ' + prev.n + " 课「" + esc(prev.title) + "」</h3>" +
        '<ol class="q-list"><li>昨天的表达还能想起来吗？先别看答案，大声说出来。</li>' +
        "<li>换一个人或一件事，还能用这些表达吗？</li>" +
        "<li>围绕昨天的话题，你能再多解释一句话吗？</li></ol>" +
        '<div class="expr-chips">' + prevExprs.slice(0, 12).map(function (e) {
          return '<span class="chip font-en">' + esc(e.text) + "</span>";
        }).join("") + "</div>" +
        '<a class="btn small" style="margin-top:12px" href="#/bank">去表达库逐个过关</a></section>';
    }

    html +=
      '<section class="card flat" aria-label="方法原则"><h3>✨ 这套方法的三条原则</h3>' +
      '<ul class="q-list" style="list-style:none;padding-left:0">' +
      "<li>· 真实对话考的是抓大意、快速反应、加上自己的想法——不是生僻词。</li>" +
      "<li>· 进步 = 卡住时换个简单说法继续说下去，而不是零停顿。</li>" +
      "<li>· 阅读 ≠ 口语。看得懂不等于说得出，所以每天必须开口。</li></ul></section>" +
      '<p class="footer-note">视频来自 YouTube 各位创作者，版权归原作者所有；本课程仅供非商业学习使用。<br>' +
      '由 Charlie（<a href="https://github.com/charliecharlie99" target="_blank" rel="noreferrer">charliecharlie99</a>）制作 · 开源分享</p>';

    app.innerHTML = html;
    app.querySelectorAll("[data-open-lesson]").forEach(function (b) {
      b.addEventListener("click", function () { location.hash = "#/lesson/" + b.getAttribute("data-open-lesson"); });
    });
    app.querySelectorAll("[data-step-toggle]").forEach(function (b) {
      b.addEventListener("click", function () {
        toggleStep(lesson.n, b.getAttribute("data-step-toggle"));
        renderTopbar(); renderHome();
      });
    });
  }

  /* ---------------- views: map ---------------- */
  var mapFilter = "全部";
  var mapQuery = "";
  function renderMap() {
    destroyPlayer();
    var cats = ["全部"].concat((DATA.categories || []).map(function (c) { return c.name; }));
    var list = LESSONS.filter(function (l) {
      if (mapFilter !== "全部" && l.category !== mapFilter) return false;
      if (mapQuery.trim()) {
        var hay = (l.title + " " + l.video.creator + " " + (l.topics || []).join(" ") + " " + l.tag + " " + l.video.title).toLowerCase();
        if (hay.indexOf(mapQuery.trim().toLowerCase()) === -1) return false;
      }
      return true;
    });
    var day = sprintDay();
    var cards = list.map(function (l) {
      var f = lessonFrac(l.n);
      var isToday = l.n === day && !sprintFinished();
      return '<button type="button" class="lesson-card' + (isToday ? " today" : "") + '" data-open-lesson="' + l.n +
        '" aria-label="Day ' + l.n + " " + esc(l.title) + "，完成 " + Math.round(f * 100) + '%">' +
        '<span class="thumb"><img src="' + thumbUrl(l) + '" alt="" loading="lazy" onerror="this.remove()">' +
        '<span class="day-badge">Day ' + l.n + "</span>" +
        (f === 1 ? '<span class="done-badge">✓</span>' : "") +
        (isToday ? '<span class="today-badge">今天</span>' : "") + "</span>" +
        '<span class="body"><span class="eyebrow">' + esc(l.category) + " · " + esc(l.tag) + " · " + esc(l.accent) + "</span>" +
        "<h3>" + esc(l.title) + "</h3>" +
        '<span class="meta">' + starsHtml(l.stars) + "<span>" + esc(l.video.creator) + "</span><span>" +
        l.sentences.length + " 句精学</span>" +
        (l.topics || []).slice(0, 2).map(function (t) { return '<span class="chip">' + esc(t) + "</span>"; }).join("") +
        "</span>" +
        '<span class="progress-line">' + pbarHtml(f, "第 " + l.n + " 课完成度") +
        '<span class="pct">' + Math.round(f * 100) + "%</span></span></span></button>";
    }).join("");

    app.innerHTML =
      '<h2 class="section-title">📅 60 天目录</h2>' +
      '<p class="section-sub">日常生活 24 · 情景对话 14 · 观点讨论 22，交错排布，难度慢慢爬升。建议按 Day 1 → 60 顺序学，也可以按兴趣跳着学。</p>' +
      '<div class="filter-row" role="group" aria-label="按分类筛选">' + cats.map(function (c) {
        return '<button type="button" data-filter="' + esc(c) + '" aria-pressed="' + (mapFilter === c) + '" class="' + (mapFilter === c ? "on" : "") + '">' + esc(c) + "</button>";
      }).join("") + "</div>" +
      '<label class="search-box">🔍<input type="search" id="map-search" placeholder="搜话题、作者、关键词…" value="' + esc(mapQuery) + '" aria-label="搜索课程"></label>' +
      '<div class="lesson-grid">' + cards + "</div>" +
      (list.length === 0 ? '<p class="empty-note">没有符合的课程，换个关键词试试。</p>' : "");

    app.querySelectorAll("[data-filter]").forEach(function (b) {
      b.addEventListener("click", function () { mapFilter = b.getAttribute("data-filter"); renderMap(); });
    });
    var search = document.getElementById("map-search");
    search.addEventListener("input", function () {
      mapQuery = search.value;
      var pos = search.selectionStart;
      renderMap();
      var s2 = document.getElementById("map-search");
      s2.focus(); s2.setSelectionRange(pos, pos);
    });
    app.querySelectorAll("[data-open-lesson]").forEach(function (b) {
      b.addEventListener("click", function () { location.hash = "#/lesson/" + b.getAttribute("data-open-lesson"); });
    });
  }

  /* ---------------- views: lesson ---------------- */
  function sentenceIdxFor(lesson, start) {
    var best = 0, bestDiff = Infinity;
    lesson.sentences.forEach(function (s, i) {
      var diff = Math.abs(s.start - start);
      if (start >= s.start - 0.5 && start <= s.end + 0.5) { best = i; bestDiff = -1; }
      else if (bestDiff >= 0 && diff < bestDiff) { best = i; bestDiff = diff; }
    });
    return best;
  }
  function playBtnHtml(lesson, idx, label) {
    var playing = isPlayingIdx(lesson, idx);
    return '<button type="button" class="play-btn' + (playing ? " playing" : "") + '" data-play="' + idx +
      '" aria-label="' + esc(label) + '" aria-pressed="' + playing + '">' + (playing ? PAUSE_SVG : PLAY_SVG) + "</button>";
  }
  function stepHeadHtml(lesson, stepKey, title, guide) {
    var done = stepDone(lesson.n, stepKey);
    return '<div class="step-head"><div><h3>' + esc(title) + '</h3><p class="guide">' + esc(guide) + "</p></div>" +
      '<button type="button" class="done-btn' + (done ? " done" : "") + '" data-step-toggle="' + stepKey +
      '" aria-pressed="' + done + '">' + (done ? "已完成 ✓" : "标记完成") + "</button></div>";
  }

  var lessonUi = null; // per-lesson transient UI state
  function renderLesson(n) {
    var lesson = lessonByN(n);
    if (!lesson) { app.innerHTML = '<p class="empty-note">这一课不存在。</p>'; return; }
    lessonUi = {
      showZh: false, clozeAnswers: {}, clozeChecked: false, compareOpen: false,
      cardIdx: 0, cardFlipped: false, recall: {}, shadow: {}, collapsed: false
    };
    var saved = state.retell[n] || { text: "", canGist: false, canOpinion: false };
    var frac = lessonFrac(n);
    var items = [].concat(lesson.phrases || [], lesson.vocab || [], lesson.slang || []);

    var sentRows = lesson.sentences.map(function (s, i) {
      return '<li class="sent-row" data-sent-row="' + i + '">' + playBtnHtml(lesson, i, "播放第 " + (i + 1) + " 句原声") +
        '<div class="txt"><p class="en font-en" style="margin:0">' + esc(s.text) + "</p>" +
        '<p class="zh" data-zh style="display:none;margin:2px 0 0">' + esc(s.zh) + "</p></div>" +
        '<span class="time">' + fmtTime(s.start) + "</span></li>";
    }).join("");

    var clozeHtml = (lesson.cloze || []).map(function (c, i) {
      var color = CLOZE_COLORS[i % CLOZE_COLORS.length];
      return '<div class="cloze-item">' + playBtnHtml(lesson, c.sentenceIdx, "播放第 " + (i + 1) + " 题原声") +
        '<div class="main"><p class="sent font-en" style="margin:0"><span class="cloze-dot" style="background:' + color + '"></span>' + esc(c.sentence) + "</p>" +
        '<div class="cloze-answer-row"><input type="text" data-cloze="' + i + '" placeholder="提示：' + esc(c.hint) + '" aria-label="第 ' + (i + 1) + ' 题答案" autocomplete="off" autocapitalize="off">' +
        '<span class="cloze-feedback" data-cloze-fb="' + i + '"></span></div>' +
        '<p class="cloze-full" data-cloze-full="' + i + '" style="display:none"></p></div></div>';
    }).join("");
    var hintsHtml = (lesson.cloze || []).map(function (c, i) {
      return '<span class="hint-tag" style="background:' + CLOZE_COLORS[i % CLOZE_COLORS.length] + '">' + esc(c.hint) + "</span>";
    }).join(" ");

    var compareHtml = lesson.sentences.map(function (s, i) {
      return '<div class="compare-item">' + playBtnHtml(lesson, i, "播放第 " + (i + 1) + " 句原声") +
        '<div class="compare-grid" style="flex:1;min-width:0"><p class="zh" style="margin:0">' + esc(s.zh) +
        '</p><p class="en font-en" style="margin:0">' + esc(s.text) + "</p></div></div>";
    }).join("");

    var studyHtml = items.map(function (it, i) {
      var idx = sentenceIdxFor(lesson, it.start);
      var color = CLOZE_COLORS[i % CLOZE_COLORS.length];
      return '<article class="study-item"><div class="head"><span class="dot" style="background:' + color + '"></span>' +
        '<div style="flex:1;min-width:0"><p class="term font-en" style="margin:0">' + esc(it.text) +
        (it.ipa ? '<span class="ipa">' + esc(it.ipa) + "</span>" : "") + "</p>" +
        '<p class="zh-line" style="margin:0">' + (it.pos ? '<span class="pos">' + esc(it.pos) + " · </span>" : "") +
        "<b>" + esc(it.zh) + "</b>" + (it.register ? ' <span class="chip">' + esc(it.register) + "</span>" : "") + "</p>" +
        (it.definition ? '<p class="def font-en" style="margin:4px 0 0">' + esc(it.definition) + "</p>" : "") +
        (it.synonyms ? '<p class="syn" style="margin:3px 0 0">近义：<span class="font-en">' + esc(it.synonyms) + "</span></p>" : "") +
        (it.note ? '<p class="note" style="margin:4px 0 0">' + esc(it.note) + "</p>" : "") +
        "</div>" + playBtnHtml(lesson, idx, "播放 " + it.text + " 的原句") + "</div>" +
        '<div class="example"><p class="en font-en" style="margin:0">' + esc(it.example) + "</p>" +
        (it.exampleZh ? '<p class="zh" style="margin:2px 0 0">' + esc(it.exampleZh) + "</p>" : "") + "</div></article>";
    }).join("");

    var patternHtml = (lesson.patterns || []).map(function (p) {
      var idx = sentenceIdxFor(lesson, p.start);
      var practice = (p.practice || []).map(function (pr) {
        return "<li>" + esc(pr.prompt) + ' <details style="display:inline"><summary style="display:inline">看参考</summary> <span class="font-en">' + esc(pr.answer) + "</span></details></li>";
      }).join("");
      return '<article class="pattern-item"><div class="row" style="align-items:flex-start"><p class="pat font-en" style="margin:0;flex:1">' + esc(p.pattern) + "</p>" +
        playBtnHtml(lesson, idx, "播放句型原句") + "</div>" +
        '<p class="explain" style="margin:5px 0 0">' + esc(p.explain) + "</p>" +
        '<p class="pex font-en" style="margin:8px 0 0">“' + esc(p.example) + '”</p>' +
        (practice ? "<ul>" + practice + "</ul>" : "") + "</article>";
    }).join("");

    var shadowHtml = lesson.sentences.map(function (s, i) {
      return '<li class="shadow-item"><p class="zh" style="margin:0">' + esc(s.zh) + "</p>" +
        '<div data-shadow-en="' + i + '"><button type="button" class="reveal" data-reveal="' + i + '">说完了，看英文答案</button></div>' +
        '<div class="controls">' + playBtnHtml(lesson, i, "播放第 " + (i + 1) + " 句跟读原声") +
        '<button type="button" class="count-btn" data-shadow-count="' + i + '" aria-label="第 ' + (i + 1) + ' 句跟读次数加一">跟读 0/3</button></div></li>';
    }).join("");

    app.innerHTML =
      '<div class="player-sticky"><div class="player-box">' +
        '<div class="player-frame" id="player-frame">' +
          '<img class="player-thumb" src="' + thumbUrl(lesson) + '" alt="' + esc(lesson.title) + ' 视频封面">' +
          '<a class="btn player-yt-link" href="' + esc(lesson.video.url) + '" target="_blank" rel="noreferrer">▶ 在 YouTube 打开原视频</a>' +
          "</div>" +
        '<div class="player-bar"><button type="button" class="btn primary small" id="play-segment">▶ 播放精学片段</button>' +
          '<span class="seg-label">' + esc(lesson.segment.label) + " · " + esc(lesson.video.creator) + "</span>" +
          '<button type="button" class="icon-btn" id="collapse-video" aria-label="收起或展开视频" aria-expanded="true"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button>' +
        "</div></div></div>" +

      '<header class="lesson-head" style="margin-top:16px">' +
        '<p class="eyebrow">Day ' + n + " · " + esc(lesson.category) + " · " + esc(lesson.tag) + " · " + esc(lesson.accent) + "</p>" +
        "<h1>" + esc(lesson.title) + "</h1>" +
        '<p class="small muted" style="margin:0">' + starsHtml(lesson.stars) + " " + esc(lesson.difficulty) +
          " · 全长 " + esc(lesson.video.durationLabel) + " · " + lesson.sentences.length + " 句精学</p>" +
        '<div style="margin-top:8px">' + (lesson.topics || []).map(function (t) { return '<span class="chip">' + esc(t) + "</span>"; }).join(" ") + "</div>" +
        '<div class="progress-line">' + pbarHtml(frac, "本课完成度") + '<span class="pct">本课完成 ' + Math.round(frac * 100) + "%</span></div>" +
        '<div class="step-chips">' + STEPS.map(function (s) {
          return '<span class="chip' + (stepDone(n, s.key) ? " on" : "") + '">' + (stepDone(n, s.key) ? "✓ " : "") + esc(s.label) + "</span>";
        }).join("") + "</div>" +
        '<div class="credit">🎬 原视频：<b class="font-en">' + esc(lesson.video.title) + "</b><br>创作者：<b>" + esc(lesson.video.creator) +
          '</b> · <a href="' + esc(lesson.video.url) + '" target="_blank" rel="noreferrer">在 YouTube 打开原视频 ↗</a>' +
          "<br>本课练习基于该视频的公开字幕片段，仅供个人学习；视频与原稿版权归创作者所有。</div>" +
      "</header>" +

      '<section class="card" aria-label="原声控制"><div class="audio-controls"><span class="lbl">🔊 原声</span>'  +
        '<div class="seg" role="group" aria-label="播放速度">' +
          '<button type="button" data-speed="0.75" aria-pressed="' + (YT.speed === 0.75) + '" class="' + (YT.speed === 0.75 ? "on" : "") + '">0.75x</button>' +
          '<button type="button" data-speed="1" aria-pressed="' + (YT.speed === 1) + '" class="' + (YT.speed === 1 ? "on" : "") + '">1x</button></div>' +
        '<button type="button" class="toggle-btn' + (YT.loop ? " on" : "") + '" id="loop-toggle" aria-pressed="' + YT.loop + '">↻ 单句循环</button>' +
        '<button type="button" class="toggle-btn" id="play-seq">▶ 连播整段</button>' +
      "</div></section>" +

      '<section class="card" aria-label="精学片段">' +
        stepHeadHtml(lesson, "input", "① 精学片段", "逐句点播放听原声跟读。想看画面点上方按钮去 YouTube 看原视频。中文先自己猜，再打开对照。") +
        '<div class="row wrap" style="margin-bottom:8px"><button type="button" class="toggle-btn" id="toggle-zh" aria-pressed="false">👁 显示中文</button></div>' +
        '<ol class="sent-list">' + sentRows + "</ol></section>" +

      '<section class="card" aria-label="表达填空">' +
        stepHeadHtml(lesson, "cloze", "② 表达填空", "点播放听原句，把挖掉的关键表达填出来。颜色和下面中文里的标注对应。") +
        clozeHtml +
        '<div class="cloze-hints"><p class="hints-label">中文对照（彩色 = 要填的表达）</p><p style="margin:0;line-height:2">' + hintsHtml + "</p></div>" +
        '<button type="button" class="btn primary block" id="check-cloze" style="margin-top:14px">检查答案</button></section>' +

      '<section class="card" aria-label="中英对照">' +
        stepHeadHtml(lesson, "compare", "③ 中英对照", "先看中文自己说一遍英文，再展开对照，纠正中式思维。") +
        '<button type="button" class="btn block" id="toggle-compare" aria-expanded="false">👁 展开中英对照</button>' +
        '<div id="compare-body" style="display:none;margin-top:10px">' + compareHtml + "</div></section>" +

      '<section class="card" aria-label="本期精讲">' +
        stepHeadHtml(lesson, "study", "④ 本期精讲", "这一段里的词汇、短语、俚语全拆开：音标、词性、英文释义、同义词、原句。") +
        studyHtml +
        '<h3 style="margin-top:20px">用法学习 · 句型</h3>' + patternHtml + "</section>" +

      '<section class="card" aria-label="闪卡复习">' +
        stepHeadHtml(lesson, "cards", "⑤ 闪卡复习", "先想意思，再翻卡。过完一轮就进表达库，按间隔自动复习。") +
        '<div id="flashcard-zone"></div></section>' +

      '<section class="card" aria-label="口语跟读">' +
        stepHeadHtml(lesson, "speak", "⑥ 口语跟读", "遮住英文，看中文自己说；卡住再看答案。然后逐句跟读原声，每句至少 3 遍。") +
        '<ol style="list-style:none;margin:0;padding:0">' + shadowHtml + "</ol></section>" +

      '<section class="card" aria-label="复述">' +
        stepHeadHtml(lesson, "retell", "⑦ 复述", "合上文本，用自己的话复述大意，再加一句你的看法。写下来或大声说完再记录。") +
        '<p class="retell-prompt">' + esc(lesson.retell) + "</p>" +
        '<div class="field"><label for="retell-text">我的复述（英文）</label>' +
        '<textarea id="retell-text" rows="5" placeholder="In this video, the speaker… I think…">' + esc(saved.text) + "</textarea></div>" +
        '<label class="check"><input type="checkbox" id="retell-gist" ' + (saved.canGist ? "checked" : "") + ">我能不看文本复述大意</label>" +
        '<label class="check"><input type="checkbox" id="retell-opinion" ' + (saved.canOpinion ? "checked" : "") + ">我能加上自己的看法</label>" +
        '<button type="button" class="btn teal block" id="save-retell" style="margin-top:10px">保存复述</button>' +
        '<div class="cloze-hints" style="margin-top:14px"><p class="hints-label">明日三问预告</p>' +
        '<ol class="q-list" style="margin:0"><li>无提示能想起本课表达吗？</li><li>换主语还能用吗？</li><li>能围绕话题多解释一句吗？</li></ol></div></section>' +

      '<div class="lesson-nav">' +
        '<button type="button" class="btn" id="prev-lesson" ' + (n <= 1 ? "disabled" : "") + ">← 上一课</button>" +
        '<button type="button" class="btn primary" id="next-lesson" ' + (n >= TOTAL ? "disabled" : "") + ">下一课 →</button></div>";

    /* --- wiring --- */
    YT.onStateChange = function () { refreshPlayButtons(lesson); };
    ensureLessonAudio(lesson.n).catch(function () {});

    document.getElementById("play-segment").addEventListener("click", function () {
      playSequence(lesson);
      this.textContent = YT.queue ? "⏸ 停止播放" : "▶ 播放精学片段";
    });
    document.getElementById("collapse-video").addEventListener("click", function () {
      lessonUi.collapsed = !lessonUi.collapsed;
      document.getElementById("player-frame").style.display = lessonUi.collapsed ? "none" : "";
      this.setAttribute("aria-expanded", String(!lessonUi.collapsed));
    });
    app.querySelectorAll("[data-speed]").forEach(function (b) {
      b.addEventListener("click", function () {
        YT.speed = parseFloat(b.getAttribute("data-speed"));
        if (localAudio) localAudio.playbackRate = YT.speed;
        app.querySelectorAll("[data-speed]").forEach(function (x) {
          var on = parseFloat(x.getAttribute("data-speed")) === YT.speed;
          x.classList.toggle("on", on); x.setAttribute("aria-pressed", String(on));
        });
      });
    });
    document.getElementById("loop-toggle").addEventListener("click", function () {
      YT.loop = !YT.loop;
      if (localAudio) localAudio.loop = YT.loop;
      this.classList.toggle("on", YT.loop);
      this.setAttribute("aria-pressed", String(YT.loop));
    });
    document.getElementById("play-seq").addEventListener("click", function () {
      playSequence(lesson);
      this.textContent = YT.queue ? "⏸ 停止连播" : "▶ 连播整段";
    });
    app.querySelectorAll("[data-play]").forEach(function (b) {
      b.addEventListener("click", function () { playSentence(lesson, +b.getAttribute("data-play")); });
    });
    app.querySelectorAll("[data-step-toggle]").forEach(function (b) {
      b.addEventListener("click", function () {
        toggleStep(n, b.getAttribute("data-step-toggle"));
        renderTopbar();
        var y = window.scrollY;
        renderLesson(n);
        window.scrollTo(0, y);
      });
    });
    document.getElementById("toggle-zh").addEventListener("click", function () {
      lessonUi.showZh = !lessonUi.showZh;
      app.querySelectorAll("[data-zh]").forEach(function (z) { z.style.display = lessonUi.showZh ? "" : "none"; });
      this.textContent = lessonUi.showZh ? "🙈 隐藏中文" : "👁 显示中文";
      this.setAttribute("aria-pressed", String(lessonUi.showZh));
    });
    app.querySelectorAll("[data-cloze]").forEach(function (inp) {
      inp.addEventListener("input", function () {
        lessonUi.clozeAnswers[inp.getAttribute("data-cloze")] = inp.value;
        lessonUi.clozeChecked = false;
        var fb = app.querySelector('[data-cloze-fb="' + inp.getAttribute("data-cloze") + '"]');
        if (fb) { fb.textContent = ""; fb.className = "cloze-feedback"; }
        document.getElementById("check-cloze").textContent = "检查答案";
      });
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); checkCloze(lesson); }
      });
    });
    document.getElementById("check-cloze").addEventListener("click", function () { checkCloze(lesson); });
    document.getElementById("toggle-compare").addEventListener("click", function () {
      lessonUi.compareOpen = !lessonUi.compareOpen;
      document.getElementById("compare-body").style.display = lessonUi.compareOpen ? "" : "none";
      this.textContent = lessonUi.compareOpen ? "🙈 收起对照" : "👁 展开中英对照";
      this.setAttribute("aria-expanded", String(lessonUi.compareOpen));
    });
    app.querySelectorAll("[data-reveal]").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = +b.getAttribute("data-reveal");
        var zone = app.querySelector('[data-shadow-en="' + i + '"]');
        zone.innerHTML = '<p class="en font-en" style="margin:5px 0 0">' + esc(lesson.sentences[i].text) + "</p>";
      });
    });
    app.querySelectorAll("[data-shadow-count]").forEach(function (b) {
      b.addEventListener("click", function () {
        var i = b.getAttribute("data-shadow-count");
        lessonUi.shadow[i] = (lessonUi.shadow[i] || 0) + 1;
        var c = lessonUi.shadow[i];
        b.textContent = "跟读 " + c + "/3" + (c >= 3 ? " ✓" : "");
        b.classList.toggle("full", c >= 3);
      });
    });
    document.getElementById("save-retell").addEventListener("click", function () {
      state.retell[n] = {
        text: document.getElementById("retell-text").value,
        canGist: document.getElementById("retell-gist").checked,
        canOpinion: document.getElementById("retell-opinion").checked
      };
      save();
      this.textContent = "已保存 ✓";
      toast("复述已保存到这台设备");
      var btn = this;
      setTimeout(function () { btn.textContent = "保存复述"; }, 2000);
    });
    var prevBtn = document.getElementById("prev-lesson");
    var nextBtn = document.getElementById("next-lesson");
    if (prevBtn) prevBtn.addEventListener("click", function () { location.hash = "#/lesson/" + (n - 1); });
    if (nextBtn) nextBtn.addEventListener("click", function () { location.hash = "#/lesson/" + (n + 1); });

    renderFlashcard(lesson, items);
  }

  function refreshPlayButtons(lesson) {
    document.querySelectorAll("[data-play]").forEach(function (b) {
      var playing = isPlayingIdx(lesson, +b.getAttribute("data-play"));
      b.classList.toggle("playing", playing);
      b.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
      b.setAttribute("aria-pressed", String(playing));
    });
    var seqBtn = document.getElementById("play-seq");
    if (seqBtn) seqBtn.textContent = YT.queue ? "⏸ 停止连播" : "▶ 连播整段";
  }

  function checkCloze(lesson) {
    lessonUi.clozeChecked = true;
    var correct = 0;
    (lesson.cloze || []).forEach(function (c, i) {
      var ok = normalizeAnswer(lessonUi.clozeAnswers[i] || "") === normalizeAnswer(c.answer);
      if (ok) correct++;
      var fb = app.querySelector('[data-cloze-fb="' + i + '"]');
      var full = app.querySelector('[data-cloze-full="' + i + '"]');
      if (fb) {
        fb.className = "cloze-feedback " + (ok ? "ok" : "no");
        fb.textContent = ok ? "✓ 对了" : "答案：" + c.answer;
      }
      if (full) {
        full.style.display = ok ? "none" : "";
        full.innerHTML = ok ? "" : "原句：<span class=\"font-en\">" + esc(c.full) + "</span>";
      }
    });
    document.getElementById("check-cloze").textContent = "检查答案（" + correct + "/" + (lesson.cloze || []).length + "）";
    if (correct === (lesson.cloze || []).length && correct > 0) toast("填空全对，听力耳朵很灵！");
  }

  function renderFlashcard(lesson, items) {
    var zone = document.getElementById("flashcard-zone");
    if (!zone || !items.length) { if (zone) zone.innerHTML = '<p class="empty-note">本课没有闪卡。</p>'; return; }
    var idx = Math.min(lessonUi.cardIdx, items.length - 1);
    var card = items[idx];
    var sIdx = sentenceIdxFor(lesson, card.start);
    zone.innerHTML =
      '<button type="button" class="flashcard" id="flashcard" aria-label="' + (lessonUi.cardFlipped ? "翻回正面" : "翻开闪卡看释义") + '">' +
      (!lessonUi.cardFlipped
        ? '<span class="term font-en">' + esc(card.text) + "</span>" +
          (card.ipa ? '<span class="ipa">' + esc(card.ipa) + "</span>" : "") +
          '<span class="tap">点一下翻卡</span>'
        : '<span class="zh">' + (card.pos ? esc(card.pos) + " · " : "") + esc(card.zh) + "</span>" +
          '<span class="ex font-en">' + esc(card.example) + "</span>" +
          (card.exampleZh ? '<span class="exzh">' + esc(card.exampleZh) + "</span>" : "")) +
      "</button>" +
      '<div class="card-nav"><button type="button" class="icon-btn" id="card-prev" aria-label="上一张闪卡" ' + (idx === 0 ? "disabled" : "") + '><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>' +
      '<span class="count">' + (idx + 1) + " / " + items.length + "</span>" +
      playBtnHtml(lesson, sIdx, "播放 " + card.text + " 的原句") +
      '<button type="button" class="icon-btn" id="card-next" aria-label="下一张闪卡" ' + (idx >= items.length - 1 ? "disabled" : "") + '><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button></div>';
    document.getElementById("flashcard").addEventListener("click", function () {
      lessonUi.cardFlipped = !lessonUi.cardFlipped;
      renderFlashcard(lesson, items);
    });
    var prev = document.getElementById("card-prev");
    var next = document.getElementById("card-next");
    if (prev) prev.addEventListener("click", function () { lessonUi.cardIdx = Math.max(0, idx - 1); lessonUi.cardFlipped = false; renderFlashcard(lesson, items); });
    if (next) next.addEventListener("click", function () { lessonUi.cardIdx = Math.min(items.length - 1, idx + 1); lessonUi.cardFlipped = false; renderFlashcard(lesson, items); });
    zone.querySelectorAll("[data-play]").forEach(function (b) {
      b.addEventListener("click", function () { playSentence(lesson, +b.getAttribute("data-play")); });
    });
  }

  /* ---------------- views: bank ---------------- */
  var bankFilter = "all";
  var bankQuery = "";
  var bankRevealed = {};
  var bankShowAll = false;
  function renderBank() {
    destroyPlayer();
    var unlocked = unlockedExprs();
    var dueCount = unlocked.filter(isDue).length;
    var masteredCount = unlocked.filter(function (e) {
      var s = exprState(e.id); return s && s.mastery === "mastered";
    }).length;
    var list = unlocked.filter(function (e) {
      if (bankFilter === "due" && !isDue(e)) return false;
      if (bankFilter === "mastered") { var s = exprState(e.id); if (!s || s.mastery !== "mastered") return false; }
      if (bankQuery.trim() && (e.text + " " + e.zh).toLowerCase().indexOf(bankQuery.trim().toLowerCase()) === -1) return false;
      return true;
    });
    var visible = bankShowAll ? list : list.slice(0, 80);
    var kindLabel = { phrase: "短语", vocab: "词汇", slang: "俚语" };

    var items = visible.map(function (e) {
      var s = exprState(e.id);
      var open = !!bankRevealed[e.id];
      var badge = !s ? '<span class="badge">新表达</span>'
        : s.mastery === "mastered" ? '<span class="badge mastered">已掌握</span>'
        : '<span class="badge reviewing">复习中</span>';
      var body = open
        ? '<div class="answer"><p class="zh" style="margin:0">' + esc(e.zh) + '</p><p class="ex font-en" style="margin:2px 0 0">' + esc(e.example) + "</p>" +
          '<div class="mark-row"><button type="button" class="btn teal" data-review="' + esc(e.id) + '" data-remembered="1">记住了</button>' +
          '<button type="button" class="btn" data-review="' + esc(e.id) + '" data-remembered="0" style="color:var(--accent)">没想起来</button></div></div>'
        : '<button type="button" class="reveal-link" data-reveal-expr="' + esc(e.id) + '">想好了，看答案</button>';
      return '<article class="bank-item"><div class="top"><p class="term font-en" style="margin:0">' + esc(e.text) + "</p>" + badge + "</div>" +
        '<p class="from">' + (e.lesson === 0 ? "种子表达" : "第 " + e.lesson + " 课") + " · " + (kindLabel[e.kind] || e.kind) +
        (s && s.dueLesson ? " · 下次复习 Day " + s.dueLesson : "") + "</p>" + body + "</article>";
    }).join("");

    app.innerHTML =
      '<h2 class="section-title">📚 表达库</h2>' +
      '<p class="section-sub">已解锁 ' + unlocked.length + " 条 · 今日待复习 " + dueCount + " 条 · 已掌握 " + masteredCount +
      " 条。先想意思，再点开看答案，然后诚实标记——系统按间隔自动安排下次复习。</p>" +
      '<div class="filter-row" role="group" aria-label="表达筛选">' +
      [["all", "全部"], ["due", "待复习"], ["mastered", "已掌握"]].map(function (f) {
        return '<button type="button" data-bank-filter="' + f[0] + '" aria-pressed="' + (bankFilter === f[0]) + '" class="' + (bankFilter === f[0] ? "on" : "") + '">' + f[1] + "</button>";
      }).join("") + "</div>" +
      '<label class="search-box">🔍<input type="search" id="bank-search" placeholder="搜英文或中文…" value="' + esc(bankQuery) + '" aria-label="搜索表达"></label>' +
      '<div style="margin-top:16px">' + items + "</div>" +
      (list.length > visible.length ? '<button type="button" class="btn block" id="bank-more">显示全部 ' + list.length + " 条</button>" : "") +
      (list.length === 0 ? '<p class="empty-note">这里还没有表达，学完一课就会自动收进来。</p>' : "");

    app.querySelectorAll("[data-bank-filter]").forEach(function (b) {
      b.addEventListener("click", function () { bankFilter = b.getAttribute("data-bank-filter"); bankShowAll = false; renderBank(); });
    });
    var search = document.getElementById("bank-search");
    search.addEventListener("input", function () {
      bankQuery = search.value;
      var pos = search.selectionStart;
      renderBank();
      var s2 = document.getElementById("bank-search");
      s2.focus(); s2.setSelectionRange(pos, pos);
    });
    app.querySelectorAll("[data-reveal-expr]").forEach(function (b) {
      b.addEventListener("click", function () { bankRevealed[b.getAttribute("data-reveal-expr")] = true; renderBank(); });
    });
    app.querySelectorAll("[data-review]").forEach(function (b) {
      b.addEventListener("click", function () {
        reviewResult(b.getAttribute("data-review"), b.getAttribute("data-remembered") === "1");
        bankRevealed[b.getAttribute("data-review")] = false;
        renderTopbar(); renderBank();
      });
    });
    var more = document.getElementById("bank-more");
    if (more) more.addEventListener("click", function () { bankShowAll = true; renderBank(); });
  }

  /* ---------------- views: weekly ---------------- */
  function renderWeekly() {
    destroyPlayer();
    var day = sprintDay();
    var week = Math.min(9, Math.max(1, Math.ceil(day / 7)));
    var saved = state.weekly[week] || { fluency: 5, comprehension: 60, stuck: 5, note: "" };
    var task = (DATA.weeklyTasks || [])[week - 1] || "";
    var prompt = "Let's have a full-English conversation for 10 minutes. " +
      "This week's topic: " + task + " " +
      "Please ask me follow-up questions, keep me talking, and only correct me at the end. " +
      "If I get stuck, give me a hint in simple English, not the answer.";
    var milestones = [
      { at: 10, label: "10 课：日常话题能开口" },
      { at: 30, label: "30 课：情景对话不慌" },
      { at: 45, label: "45 课：观点表达有条理" },
      { at: 60, label: "60 课：全英交流收官" }
    ];
    var done = completedLessons();
    var trendWeeks = Object.keys(state.weekly).map(Number).sort(function (a, b) { return a - b; });

    app.innerHTML =
      '<h2 class="section-title">🏆 每周测试 · 第 ' + week + " 周</h2>" +
      '<section class="card"><h3>本周长复述</h3><p style="margin:6px 0 0;font-size:15px">' + esc(task) + "</p>" +
      '<p class="guide">把本周的表达串成一段话：介绍近况 → 解释意外 → 表达看法。</p></section>' +
      '<section class="card"><h3>10 分钟全英对话测试</h3>' +
      '<p class="guide">复制下面的提示词发给 Muse 或任何陪练，聊完回来给自己打分。</p>' +
      '<p class="prompt-box font-en">' + esc(prompt) + "</p>" +
      '<button type="button" class="btn small" id="copy-prompt">📋 复制提示词</button>' +
      '<div class="field"><label for="fluency">流利度 <span id="fluency-v">' + saved.fluency + "</span>/10</label>" +
      '<input type="range" id="fluency" min="1" max="10" step="1" value="' + saved.fluency + '"></div>' +
      '<div class="field"><label for="comprehension">听懂率 <span id="comprehension-v">' + saved.comprehension + "</span>%</label>" +
      '<input type="range" id="comprehension" min="0" max="100" step="5" value="' + saved.comprehension + '"></div>' +
      '<div class="field"><label for="stuck">卡住次数</label><input type="number" id="stuck" min="0" value="' + saved.stuck + '"></div>' +
      '<div class="field"><label for="week-note">一句备注</label><input type="text" id="week-note" placeholder="比如：聊化妆时词不够用" value="' + esc(saved.note || "") + '"></div>' +
      '<button type="button" class="btn primary block" id="save-weekly" style="margin-top:16px">记录第 ' + week + " 周测试</button></section>" +
      (trendWeeks.length
        ? '<section class="card"><h3>流利度趋势</h3><div class="trend">' + trendWeeks.map(function (w) {
            var t = state.weekly[w];
            return '<div class="col"><span class="v">' + t.fluency + '</span><div class="bar" style="height:' + (t.fluency * 10) + 'px" role="img" aria-label="第 ' + w + " 周流利度 " + t.fluency + " 分，听懂率 " + t.comprehension + '%"></div><span class="w">W' + w + "</span></div>";
          }).join("") + "</div></section>"
        : "") +
      '<section class="card"><h3>🎖 里程碑</h3>' + milestones.map(function (m) {
        var reached = done >= m.at;
        return '<div class="milestone' + (reached ? " reached" : "") + '"><span class="dot">' + (reached ? "✓" : m.at) + "</span><span>" + esc(m.label) + "</span></div>";
      }).join("") + "</section>";

    document.getElementById("copy-prompt").addEventListener("click", function () {
      var btn = this;
      function doneCopy() { btn.textContent = "已复制 ✓"; setTimeout(function () { btn.textContent = "📋 复制提示词"; }, 2000); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(prompt).then(doneCopy, function () { toast("复制失败，请长按文本手动复制"); });
      } else {
        var ta = document.createElement("textarea");
        ta.value = prompt; document.body.appendChild(ta); ta.select();
        try { document.execCommand("copy"); doneCopy(); } catch (e) { toast("复制失败，请长按文本手动复制"); }
        ta.remove();
      }
    });
    document.getElementById("fluency").addEventListener("input", function () {
      document.getElementById("fluency-v").textContent = this.value;
    });
    document.getElementById("comprehension").addEventListener("input", function () {
      document.getElementById("comprehension-v").textContent = this.value;
    });
    document.getElementById("save-weekly").addEventListener("click", function () {
      state.weekly[week] = {
        fluency: +document.getElementById("fluency").value,
        comprehension: +document.getElementById("comprehension").value,
        stuck: Math.max(0, +document.getElementById("stuck").value || 0),
        note: document.getElementById("week-note").value
      };
      state.activity[todayStr()] = true;
      save();
      toast("第 " + week + " 周测试已记录");
      renderWeekly();
    });
  }

  /* ---------------- views: me ---------------- */
  function renderMe() {
    destroyPlayer();
    var mastered = 0;
    Object.keys(state.expr).forEach(function (id) { if (state.expr[id].mastery === "mastered") mastered++; });
    var retellCount = Object.keys(state.retell).filter(function (k) { return (state.retell[k].text || "").trim(); }).length;
    var weeklyCount = Object.keys(state.weekly).length;

    app.innerHTML =
      '<section class="card" aria-label="我的统计"><div class="hero">' +
        ringHtml(overallFrac(), Math.round(overallFrac() * 100) + "%", completedLessons() + "/" + TOTAL + " 课") +
        '<div class="me-grid">' +
          '<div class="cell"><b>' + streakDays() + '</b><span>连续天数</span></div>' +
          '<div class="cell"><b>' + mastered + '</b><span>已掌握表达</span></div>' +
          '<div class="cell"><b>' + retellCount + '</b><span>已写复述</span></div>' +
          '<div class="cell"><b>' + weeklyCount + '</b><span>周测次数</span></div>' +
        "</div></div></section>" +

      '<section class="card" aria-label="设置"><h3>⏱ 每日设置</h3>' +
        '<div class="field"><label for="minutes">每天目标分钟数</label><input type="number" id="minutes" min="5" max="240" value="' + (state.settings.dailyMinutes || 45) + '"></div>' +
        '<div class="field"><label for="start-date">冲刺开始日期（Day 1）</label><input type="date" id="start-date" value="' + esc(state.startDate) + '">' +
        '<p class="guide">改这里会重新计算「今天是 Day 几」，进度本身不会丢。</p></div>' +
        '<button type="button" class="btn teal block" id="save-settings" style="margin-top:14px">保存设置</button></section>' +

      '<section class="card" aria-label="进度备份"><h3>💾 进度备份与迁移</h3>' +
        '<p class="guide">进度只存在这台设备的浏览器里。换手机、清缓存之前，先导出一份备份；新设备上导入即可继续。</p>' +
        '<div class="row wrap"><button type="button" class="btn primary" id="export-progress">⬇ 导出进度 JSON</button>' +
        '<button type="button" class="btn" id="import-progress">⬆ 导入进度 JSON</button>' +
        '<input type="file" id="import-file" accept="application/json,.json" style="display:none" aria-label="选择进度备份文件"></div>' +
        '<p class="small muted" id="backup-note" style="margin-top:10px"></p></section>' +

      '<section class="card" aria-label="终局自评"><h3>🏆 Day 60 终局自评</h3>' +
        '<p class="guide">收官时，诚实勾选你能做到的。</p>' +
        (DATA.assessmentItems || []).map(function (item) {
          return '<label class="check"><input type="checkbox" data-assess="' + esc(item.key) + '" ' + (state.assessment[item.key] ? "checked" : "") + ">" + esc(item.label) + "</label>";
        }).join("") + "</section>" +

      '<section class="card" aria-label="关于"><h3>关于这个冲刺</h3>' +
        '<p class="small muted" style="margin:0">60 节课全部基于真实 YouTube 视频的字幕片段：日常生活 24 · 情景对话 14 · 观点讨论 22。每天约 ' + (state.settings.dailyMinutes || 45) + ' 分钟：精学 → 填空 → 对照 → 精讲 → 闪卡 → 跟读 → 复述，次日用三问复习。视频与原稿版权归各位创作者所有，本站仅供个人学习。</p>' +
        '<button type="button" class="btn small danger" id="reset-progress" style="margin-top:14px">清空全部进度（慎用）</button></section>';

    document.getElementById("save-settings").addEventListener("click", function () {
      var mins = Math.max(5, Math.min(240, +document.getElementById("minutes").value || 45));
      var sd = document.getElementById("start-date").value;
      state.settings.dailyMinutes = mins;
      if (sd) state.startDate = sd;
      save();
      renderTopbar();
      toast("设置已保存");
      renderMe();
    });
    app.querySelectorAll("[data-assess]").forEach(function (cb) {
      cb.addEventListener("change", function () {
        if (cb.checked) state.assessment[cb.getAttribute("data-assess")] = true;
        else delete state.assessment[cb.getAttribute("data-assess")];
        save();
      });
    });
    document.getElementById("export-progress").addEventListener("click", function () {
      var payload = {
        app: "english-sprint-60", version: 1, exportedAt: new Date().toISOString(), state: state
      };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "english-sprint-progress-" + todayStr() + ".json";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
      document.getElementById("backup-note").textContent = "已导出。把这个 JSON 文件存到云盘或发给自己，换设备时导入即可。";
    });
    var fileInput = document.getElementById("import-file");
    document.getElementById("import-progress").addEventListener("click", function () { fileInput.click(); });
    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result));
          var incoming = data && data.state ? data.state : data;
          if (!incoming || typeof incoming !== "object" || !incoming.steps) throw new Error("bad format");
          if (!window.confirm("导入会覆盖当前设备上的进度，确定继续吗？")) return;
          var d = defaultState();
          for (var k in d) if (incoming[k] === undefined) incoming[k] = d[k];
          state = incoming;
          save();
          renderTopbar();
          toast("进度导入成功");
          renderMe();
        } catch (e) {
          toast("导入失败：这不是有效的进度备份文件");
        }
        fileInput.value = "";
      };
      reader.onerror = function () {
        toast("读取备份文件失败，请重试");
        fileInput.value = "";
      };
      reader.readAsText(file);
    });
    document.getElementById("reset-progress").addEventListener("click", function () {
      if (!window.confirm("确定要清空全部进度吗？建议先导出备份。此操作不可恢复。")) return;
      state = defaultState();
      save();
      renderTopbar();
      toast("进度已清空，从 Day 1 重新开始");
      renderMe();
    });
  }

  /* ---------------- router ---------------- */
  function setActiveTab(tab) {
    document.querySelectorAll(".tabbar a").forEach(function (a) {
      a.classList.toggle("active", a.getAttribute("data-tab") === tab);
    });
  }
  function route() {
    ensureThumbs();
    var hash = location.hash || "#/";
    var m = hash.match(/^#\/lesson\/(\d+)/);
    renderTopbar();
    if (m) {
      setActiveTab("lesson");
      renderLesson(Math.min(TOTAL, Math.max(1, +m[1])));
      window.scrollTo(0, 0);
      return;
    }
    if (hash.indexOf("#/lesson") === 0) {
      setActiveTab("lesson");
      renderLesson(sprintDay());
      window.scrollTo(0, 0);
      return;
    }
    if (hash.indexOf("#/map") === 0) { setActiveTab("map"); renderMap(); window.scrollTo(0, 0); return; }
    if (hash.indexOf("#/bank") === 0) { setActiveTab("bank"); renderBank(); window.scrollTo(0, 0); return; }
    if (hash.indexOf("#/weekly") === 0) { setActiveTab("weekly"); renderWeekly(); window.scrollTo(0, 0); return; }
    if (hash.indexOf("#/me") === 0) { setActiveTab("me"); renderMe(); window.scrollTo(0, 0); return; }
    setActiveTab("home");
    renderHome();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  if (!LESSONS.length) {
    var tries = 0;
    (function loadData() {
      tries++;
      var s = document.createElement("script");
      s.src = "data.js?v=5&r=" + tries;
      s.onload = function () {
        if (window.SPRINT_DATA && SPRINT_DATA.lessons && SPRINT_DATA.lessons.length) {
          DATA = SPRINT_DATA; LESSONS = DATA.lessons; TOTAL = LESSONS.length;
          route();
        } else if (tries < 3) { loadData(); } else { showLoadFail(); }
      };
      s.onerror = function () { if (tries < 3) { setTimeout(loadData, 800); } else { showLoadFail(); } };
      document.head.appendChild(s);
    })();
    function showLoadFail() {
      var main = document.querySelector("main") || document.body;
      main.innerHTML = '<div style="padding:48px 24px;text-align:center"><p style="font-size:17px;line-height:1.7">课程数据没加载出来，多半是网络慢。<br>点下面按钮重试，或换个浏览器打开。</p><button onclick="location.reload()" style="margin-top:16px;padding:12px 28px;border:none;border-radius:999px;background:#e8502f;color:#fff;font-size:16px">重新加载</button></div>';
    }
    var main0 = document.querySelector("main");
    if (main0) main0.innerHTML = '<div style="padding:48px 24px;text-align:center;font-size:16px">正在加载课程…</div>';
  } else {
    route();
  }
})();
