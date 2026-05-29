"use strict";

(function () {
  var D = window.DATA;
  // Nhãn lựa chọn A, B, C, ... không giới hạn số đáp án
  function keyLabel(i) {
    var s = "";
    i += 1;
    while (i > 0) { i--; s = String.fromCharCode(65 + (i % 26)) + s; i = Math.floor(i / 26); }
    return s;
  }

  // ----- Tiện ích -----
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Lấy tối đa n phần tử khác nhau từ pool, loại bỏ những giá trị trong exclude
  function pickDistinct(pool, n, exclude) {
    var seen = {};
    (exclude || []).forEach(function (e) { seen[e] = true; });
    var out = [];
    var p = shuffle(pool);
    for (var i = 0; i < p.length && out.length < n; i++) {
      if (!seen[p[i]]) { seen[p[i]] = true; out.push(p[i]); }
    }
    return out;
  }

  // ----- Dựng câu hỏi -----
  function buildLabelQuestion(cat, item) {
    var distractors = pickDistinct(D.taxonomy[cat], 3, [item.label]);
    var opts = shuffle([item.label].concat(distractors));
    return {
      cat: cat,
      prompt: D.cats[cat].prompt,
      body: item.text,
      options: opts,
      answer: opts.indexOf(item.label),
      explain: item.fix ? ("<b>Sửa lại:</b> " + item.fix) : null
    };
  }

  function buildSpellingQuestion(item, allItems) {
    // Đáp án nhiễu: dạng viết sai của chính từ đó + 2 từ viết sai của từ khác
    var otherWrongs = [];
    for (var i = 0; i < allItems.length; i++) {
      if (allItems[i].correct !== item.correct) otherWrongs.push(allItems[i].wrong);
    }
    var extra = pickDistinct(otherWrongs, 2, [item.correct, item.wrong]);
    var opts = shuffle([item.correct, item.wrong].concat(extra));
    return {
      cat: "chinh-ta",
      prompt: D.cats["chinh-ta"].prompt,
      body: "",
      options: opts,
      answer: opts.indexOf(item.correct),
      explain: "<b>Đúng:</b> " + item.correct + ". " + item.rule
    };
  }

  // Câu hỏi có sẵn danh sách đáp án (số đáp án không giới hạn) – dùng cho phần điền v/d, gi/r
  function buildCustomQuestion(cat, item) {
    var pairs = item.options.map(function (opt, i) { return { opt: opt, correct: i === item.answer }; });
    pairs = shuffle(pairs);
    return {
      cat: cat,
      prompt: item.prompt || D.cats[cat].prompt,
      body: item.text || "",
      options: pairs.map(function (p) { return p.opt; }),
      answer: pairs.map(function (p) { return p.correct; }).indexOf(true),
      explain: item.explain || null
    };
  }

  var LABEL_CATS = { "loi-cau": 1, "lien-ket": 1, "dung-tu": 1 };

  function buildQuiz(cats, count) {
    var pool = [];
    cats.forEach(function (cat) {
      D[cat].forEach(function (item) { pool.push({ cat: cat, item: item }); });
    });
    pool = shuffle(pool);
    if (count !== "all") pool = pool.slice(0, Math.min(count, pool.length));

    return pool.map(function (entry) {
      if (entry.cat === "chinh-ta") return buildSpellingQuestion(entry.item, D["chinh-ta"]);
      if (LABEL_CATS[entry.cat]) return buildLabelQuestion(entry.cat, entry.item);
      return buildCustomQuestion(entry.cat, entry.item); // câu hỏi tự định nghĩa đáp án
    });
  }

  // ----- Trạng thái -----
  var quiz = [];
  var idx = 0;
  var score = 0;
  var wrongLog = [];

  // ----- DOM -----
  var $ = function (id) { return document.getElementById(id); };
  var setupEl = $("setup"), quizEl = $("quiz"), resultEl = $("result");

  function show(el) {
    [setupEl, quizEl, resultEl].forEach(function (s) { s.classList.add("hidden"); });
    el.classList.remove("hidden");
    window.scrollTo(0, 0);
  }

  // ----- Màn hình chọn -----
  function renderSetup() {
    var list = $("cat-list");
    list.innerHTML = "";
    var total = 0;
    Object.keys(D.cats).forEach(function (cat) {
      var n = D[cat].length;
      total += n;
      var label = document.createElement("label");
      label.innerHTML =
        '<input type="checkbox" class="cat-cb" value="' + cat + '" checked>' +
        '<span class="cat-name">' + D.cats[cat].name + '</span>' +
        '<span class="cat-count">' + n + ' câu</span>';
      list.appendChild(label);
    });
    $("bank-info").textContent = "Tổng cộng " + total + " câu hỏi trong ngân hàng.";
  }

  function selectedCats() {
    var out = [];
    var cbs = document.querySelectorAll(".cat-cb");
    for (var i = 0; i < cbs.length; i++) if (cbs[i].checked) out.push(cbs[i].value);
    return out;
  }

  function selectedCount() {
    var v = document.querySelector('input[name=count]:checked').value;
    return v === "all" ? "all" : parseInt(v, 10);
  }

  $("start-btn").addEventListener("click", function () {
    var cats = selectedCats();
    if (cats.length === 0) {
      $("setup-msg").textContent = "Hãy chọn ít nhất một loại bài tập.";
      return;
    }
    $("setup-msg").textContent = "";
    quiz = buildQuiz(cats, selectedCount());
    idx = 0; score = 0; wrongLog = [];
    show(quizEl);
    renderQuestion();
  });

  // ----- Màn hình quiz -----
  function renderQuestion() {
    var q = quiz[idx];
    $("progress").textContent = "Câu " + (idx + 1) + " / " + quiz.length;
    $("score-live").innerHTML = "Điểm: <b>" + score + "</b>";
    $("progress-fill").style.width = ((idx + 1) / quiz.length * 100) + "%";
    var catEl = $("q-cat");
    catEl.textContent = D.cats[q.cat].name;
    catEl.className = "chip chip-" + q.cat;
    $("q-prompt").textContent = q.prompt;

    var body = $("q-body");
    if (q.body) { body.textContent = q.body; body.classList.remove("empty"); }
    else { body.textContent = ""; body.classList.add("empty"); }

    var box = $("options");
    box.innerHTML = "";
    q.options.forEach(function (opt, i) {
      var b = document.createElement("button");
      b.className = "opt";
      b.innerHTML = '<span class="key">' + keyLabel(i) + '.</span>' + escapeHtml(opt);
      b.addEventListener("click", function () { answer(i); });
      box.appendChild(b);
    });

    $("explain").classList.add("hidden");
    var next = $("next-btn");
    next.classList.add("hidden");
    next.textContent = (idx === quiz.length - 1) ? "Xem kết quả" : "Câu tiếp →";
  }

  function answer(choice) {
    var q = quiz[idx];
    var btns = $("options").querySelectorAll(".opt");
    for (var i = 0; i < btns.length; i++) {
      btns[i].disabled = true;
      if (i === q.answer) btns[i].classList.add("correct");
      else if (i === choice) btns[i].classList.add("wrong");
    }

    if (choice === q.answer) {
      score++;
      $("score-live").innerHTML = "Điểm: <b>" + score + "</b>";
    } else {
      wrongLog.push({
        prompt: q.prompt, body: q.body,
        yours: q.options[choice], correct: q.options[q.answer],
        explain: q.explain
      });
    }

    if (q.explain) {
      var ex = $("explain");
      ex.innerHTML = q.explain;
      ex.classList.remove("hidden");
    }
    $("next-btn").classList.remove("hidden");
  }

  $("next-btn").addEventListener("click", function () {
    idx++;
    if (idx >= quiz.length) renderResult();
    else renderQuestion();
  });

  // ----- Màn hình kết quả -----
  function renderResult() {
    show(resultEl);
    var pct = Math.round((score / quiz.length) * 100);
    $("result-score").textContent = "Đúng " + score + " / " + quiz.length + " câu";
    $("result-pct").textContent = "Tỉ lệ chính xác: " + pct + "%";

    var rev = $("review");
    rev.innerHTML = "";
    if (wrongLog.length === 0) {
      rev.innerHTML = '<p class="rev-head">Tuyệt vời! Bạn trả lời đúng tất cả.</p>';
      return;
    }
    var h = document.createElement("p");
    h.className = "lead rev-head";
    h.textContent = "Xem lại " + wrongLog.length + " câu sai:";
    rev.appendChild(h);

    wrongLog.forEach(function (w) {
      var d = document.createElement("div");
      d.className = "rev-item";
      var html = '<div class="rev-q">' + escapeHtml(w.prompt) + '</div>';
      if (w.body) html += '<div class="rev-body">' + escapeHtml(w.body) + '</div>';
      html += '<div class="rev-wrong">Bạn chọn: ' + escapeHtml(w.yours) + '</div>';
      html += '<div class="rev-correct">Đáp án đúng: ' + escapeHtml(w.correct) + '</div>';
      if (w.explain) html += '<div class="rev-explain">' + w.explain + '</div>';
      d.innerHTML = html;
      rev.appendChild(d);
    });
  }

  $("restart-btn").addEventListener("click", function () { show(setupEl); });

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ----- Khởi động -----
  renderSetup();
  show(setupEl);
})();
