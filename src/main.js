import { ACADEMY_PAGES, PAGE_REVIEWS, HIGH_YIELD_REVIEW } from "./data/lectureData.js";
import { MCQ_BANK } from "./data/mcqBank.js";
import { cleanupAllStudios, mountMediaStudio } from "./mediaStudio.js";
import { lookupLiteralSelection } from "./data/literalDict.js";

const PAGES = ACADEMY_PAGES;
const REVIEWS = PAGE_REVIEWS;
const HIGH_YIELD = HIGH_YIELD_REVIEW;
const QBANK = MCQ_BANK;

window.ACADEMY_PAGES = PAGES;
window.PAGE_REVIEWS = REVIEWS;
window.HIGH_YIELD_REVIEW = HIGH_YIELD;
window.MCQ_BANK = QBANK;
window.VisualSimEngine = {
  cleanupAll: cleanupAllStudios,
  mountTopicVisual: (topic) => {
    if (!topic || !topic.id) return;
    const stage = document.getElementById("vis-" + topic.id);
    if (!stage) return;
    mountMediaStudio(stage, topic);
  }
};

const STORAGE_KEY = "dr_yaser_ortho_lec14_extraction_v1";
const IDB_NAME = "DrYaserOrthoLec14DB";

const state = {
  theme: "light",
  currentView: "lecture",
  currentPage: 1,
  completedPages: [],
  completedTopics: [],
  bookmarkedTopics: [],
  reviewCompletedTopics: [],
  reviewHardTopics: [],
  answeredMcqs: {},
  testHistory: []
};

function applyTheme(t) {
  state.theme = t === "dark" ? "dark" : "light";
  document.documentElement.classList.toggle("dark", state.theme === "dark");
}

function saveToIdb(payload) {
  if (!window.indexedDB) return;
  try {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("academyState")) {
        db.createObjectStore("academyState", { keyPath: "id" });
      }
    };
    req.onsuccess = (e) => {
      const db = e.target.result;
      const tx = db.transaction(["academyState"], "readwrite");
      tx.objectStore("academyState").put({
        id: "main",
        data: payload,
        updatedAt: Date.now()
      });
    };
  } catch {
  }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        Object.keys(state).forEach((k) => {
          const val = parsed[k];
          if (val !== void 0) {
            state[k] = val;
          }
        });
      }
    }
  } catch {
  }
  if (state.currentPage < 1 || state.currentPage > PAGES.length) {
    state.currentPage = 1;
  }
  applyTheme(state.theme);
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
  }
  saveToIdb(state);
  updateGlobalProgressUI();
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeMarkHtml(str) {
  const escaped = esc(str);
  return escaped
    .replace(
      /&lt;mark\s+class=&quot;(hl-(?:def|func|cause|warn|class|diff|num|exam|explain))&quot;(?:\s+data-pair=&quot;(\d+)&quot;)?(?:\s+data-layer=&quot;(def|func|cause|warn|class|diff|num|exam)&quot;)?&gt;/g,
      (_, cls, pairId, layer) =>
        '<mark class="' +
        cls +
        '"' +
        (pairId ? ' data-pair="' + pairId + '"' : "") +
        (layer ? ' data-layer="' + layer + '"' : "") +
        ">"
    )
    .replace(/&lt;\/mark&gt;/g, "</mark>");
}

function stripHtml(html) {
  const d = document.createElement("div");
  d.innerHTML = html || "";
  return (d.textContent || "").trim();
}

function showToast(msg) {
  const el = document.getElementById("toastBanner");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  window.clearTimeout(showToast._t);
  showToast._t = window.setTimeout(() => {
    el.classList.remove("show");
  }, 2400);
}

function openDrawer() {
  document.getElementById("drawerBackdrop")?.classList.add("open");
  document.getElementById("sideDrawer")?.classList.add("open");
}

function closeDrawer() {
  document.getElementById("drawerBackdrop")?.classList.remove("open");
  document.getElementById("sideDrawer")?.classList.remove("open");
}

function updateGlobalProgressUI() {
  const fill = document.getElementById("globalProgressFill");
  const totalTopics = PAGES.reduce((acc, p) => acc + p.topics.length, 0);
  if (fill && totalTopics > 0) {
    const pct = Math.min(100, Math.round((state.completedTopics.length / totalTopics) * 100));
    fill.style.width = pct + "%";
  }
  const resumeBtn = document.getElementById("resumeStudyBtn");
  if (resumeBtn) {
    resumeBtn.textContent =
      state.currentPage > 1 ? "أكمل من الصفحة " + state.currentPage : "ابدأ من الصفحة 1";
  }
  const drawerGrid = document.getElementById("drawerPagesGrid");
  if (drawerGrid) {
    drawerGrid.innerHTML = PAGES.map((p) => {
      let cls = "drawer-page-chip";
      if (p.pageNumber === state.currentPage) cls += " current";
      else if (state.completedPages.indexOf(p.pageNumber) !== -1) cls += " done";
      return '<button type="button" class="' + cls + '" data-jump-page="' + p.pageNumber + '">' + p.pageNumber + "</button>";
    }).join("");
    drawerGrid.querySelectorAll("[data-jump-page]").forEach((b) => {
      b.addEventListener("click", () => {
        const pn = Number(b.getAttribute("data-jump-page"));
        closeDrawer();
        switchView("lecture");
        goToPage(pn);
      });
    });
  }
}

function switchView(view, skipScrollTop = false) {
  const normalized = view === "review" || view === "qbank" ? view : "lecture";
  state.currentView = normalized;
  saveState();
  document.querySelectorAll(".nav-tab").forEach((t) => {
    t.classList.toggle("active", t.getAttribute("data-view") === normalized);
  });
  document.querySelectorAll(".drawer-section-btn").forEach((t) => {
    t.classList.toggle("active", t.getAttribute("data-drawer-view") === normalized);
  });
  document.getElementById("viewLecture")?.classList.toggle("hidden", normalized !== "lecture");
  document.getElementById("viewReview")?.classList.toggle("hidden", normalized !== "review");
  document.getElementById("viewQbank")?.classList.toggle("hidden", normalized !== "qbank");
  if (normalized !== "lecture") {
    cleanupAllStudios();
  }
  if (normalized === "qbank") cleanupLiteralTranslator();
  if (normalized === "lecture") renderLecturePage(state.currentPage);
  if (normalized === "review") renderFocusedReviewView();
  if (normalized === "qbank") renderQbankView();
  if (!skipScrollTop) {
    if (normalized === "review") {
      document.getElementById("viewReview")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (normalized === "qbank") {
      document.getElementById("viewQbank")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }
}

function openLightbox(title, html) {
  const titleEl = document.getElementById("lightboxTitle");
  const bodyEl = document.getElementById("lightboxBody");
  if (titleEl) titleEl.textContent = title;
  if (bodyEl) bodyEl.innerHTML = html;
  document.getElementById("lightboxOverlay")?.classList.add("open");
  document.body.style.overflow = "hidden";
}

function closeLightbox() {
  document.getElementById("lightboxOverlay")?.classList.remove("open");
  const bodyEl = document.getElementById("lightboxBody");
  if (bodyEl) bodyEl.innerHTML = "";
  document.body.style.overflow = "";
}

function findTopic(topicId) {
  for (let i = 0; i < PAGES.length; i++) {
    for (let j = 0; j < PAGES[i].topics.length; j++) {
      if (PAGES[i].topics[j].id === topicId) {
        return { page: PAGES[i], topic: PAGES[i].topics[j] };
      }
    }
  }
  return null;
}

function jumpToQuestionSource(q) {
  if (!q) return;
  closeLightbox();
  closeDrawer();
  state.currentPage = q.page || 1;
  switchView("lecture", true);
  goToPage(q.page || 1, true);
  window.setTimeout(() => {
    const topicEl = document.getElementById("topic-" + q.topicId);
    if (!topicEl) return;
    topicEl.querySelectorAll(".ms-sync-flash, .mcq-source-flash, .hl-pair-active").forEach((el) => {
      el.classList.remove("ms-sync-flash", "mcq-source-flash", "hl-pair-active");
    });
    let scrollTarget = null;
    if (q.sourcePair !== null && q.sourcePair !== undefined) {
      const pairEls = Array.from(topicEl.querySelectorAll('mark[data-pair="' + q.sourcePair + '"]'));
      if (pairEls.length) {
        pairEls.forEach((el) => el.classList.add("ms-sync-flash", "hl-pair-active"));
        scrollTarget = pairEls[0];
      }
    }
    const keys = (q.sourceKeywords || []).map((k) => String(k).toLowerCase()).filter(Boolean);
    if (keys.length) {
      const matchedMarks = Array.from(topicEl.querySelectorAll("mark")).filter((mk) => {
        const txt = (mk.textContent || "").toLowerCase();
        return keys.some((k) => txt.indexOf(k) !== -1);
      });
      if (matchedMarks.length) {
        matchedMarks.forEach((mk) => {
          mk.classList.add("ms-sync-flash");
          const pid = mk.getAttribute("data-pair");
          if (pid) {
            topicEl.querySelectorAll('mark[data-pair="' + pid + '"]').forEach((p) => {
              p.classList.add("ms-sync-flash", "hl-pair-active");
            });
          }
        });
        if (!scrollTarget) scrollTarget = matchedMarks[0];
      } else {
        const blocks = Array.from(topicEl.querySelectorAll(".en-block p, .en-block li, .iq-block p"));
        const hit = blocks.find((b) => {
          const txt = (b.textContent || "").toLowerCase();
          return keys.some((k) => txt.indexOf(k) !== -1);
        });
        if (hit) {
          hit.classList.add("mcq-source-flash");
          if (!scrollTarget) scrollTarget = hit;
        }
      }
    }
    if (!scrollTarget) {
      scrollTarget = topicEl;
      topicEl.classList.add("mcq-source-flash");
    } else if (scrollTarget.closest("p, li")) {
      scrollTarget.closest("p, li").classList.add("mcq-source-flash");
    }
    scrollTarget.scrollIntoView({ behavior: "smooth", block: "center" });
    showToast("تم نقلك مباشرة إلى موضع السؤال وجوابه بالصفحة " + q.page);
  }, 140);
}

function openTopicReviewLightbox(topicId) {
  const res = findTopic(topicId);
  if (!res) return;
  const t = res.topic;
  const rev = t.review || { focusPoints: [], terms: [], compare: null };
  const isRevDone = state.reviewCompletedTopics.indexOf(t.id) !== -1;
  const isHard = state.reviewHardTopics.indexOf(t.id) !== -1;
  let html =
    '<div style="margin-bottom:16px;"><div style="font-size:0.85rem; color:var(--turquoise); font-weight:800;">' +
    esc(t.indexLabel) +
    '</div><div class="ltr" style="font-size:1.15rem; font-weight:800; color:var(--navy);">' +
    esc(t.titleEn) +
    '</div><div style="color:var(--text-secondary); font-weight:700;">' +
    esc(t.titleAr) +
    "</div></div>";
  if (rev.simpleWay) {
    html +=
      '<div style="padding:14px 16px; border-radius:12px; background:var(--gold-bg); border:1px solid rgba(180,138,62,0.34); margin-bottom:16px;"><div style="font-weight:800; color:var(--gold); margin-bottom:6px; font-size:0.95rem;">أبسط طريقة تفهمها</div><div style="font-weight:600; color:var(--text-primary); line-height:2.05;">' +
      safeMarkHtml(rev.simpleWay) +
      "</div></div>";
  }
  html +=
    '<div style="padding:16px; border-radius:12px; background:var(--bg-canvas); border:1px solid var(--border-hairline); margin-bottom:16px;"><div style="font-weight:800; color:var(--navy); margin-bottom:10px;">أبرز النقاط المركزة للامتحان</div><ul style="padding-right:18px; display:flex; flex-direction:column; gap:10px; line-height:2.05;">';
  (rev.focusPoints || []).forEach((pt) => {
    html += "<li>" + safeMarkHtml(pt) + "</li>";
  });
  html += "</ul></div>";
  if (rev.terms && rev.terms.length) {
    html +=
      '<div style="font-weight:800; color:var(--navy); margin-bottom:10px;">بطاقات استرجاع المصطلحات اضغط لكشف الشرح</div><div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:10px; margin-bottom:16px;">';
    rev.terms.forEach((term) => {
      html +=
        '<div class="flashcard" role="button" tabindex="0" aria-expanded="false"><div class="ltr" style="font-weight:800; color:var(--navy);">' +
        esc(term.en) +
        '</div><div class="fc-hint" style="font-size:0.78rem; color:var(--turquoise); margin-top:4px;">اضغط هنا لإظهار المعنى</div><div class="fc-ans hidden" style="margin-top:8px; padding-top:8px; border-top:1px dashed var(--border-strong); font-size:0.9rem; line-height:2.0;">' +
        safeMarkHtml(term.iq) +
        "</div></div>";
    });
    html += "</div>";
  }
  if (rev.compare) {
    html +=
      '<div style="padding:16px; border-radius:12px; background:var(--turquoise-bg); border:1px solid rgba(13,148,136,0.25); margin-bottom:16px;"><div style="font-weight:800; color:var(--navy); margin-bottom:10px;">' +
      esc(rev.compare.title) +
      '</div><div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:12px; line-height:2.0;"><div style="background:var(--bg-surface); padding:12px; border-radius:8px;"><div style="font-weight:800; color:var(--turquoise);">' +
      esc(rev.compare.aLabel) +
      "</div><div>" +
      safeMarkHtml(rev.compare.aText) +
      '</div></div><div style="background:var(--bg-surface); padding:12px; border-radius:8px;"><div style="font-weight:800; color:var(--gold);">' +
      esc(rev.compare.bLabel) +
      "</div><div>" +
      safeMarkHtml(rev.compare.bText) +
      "</div></div></div></div>";
  }
  html +=
    '<div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:space-between; padding-top:12px; border-top:1px solid var(--border-hairline);"><button class="btn-primary" id="lbMarkRevDone">' +
    (isRevDone ? "تمت مراجعة هذا الموضوع" : "تثبيت إتمام المراجعة") +
    '</button><button class="btn-secondary" id="lbToggleHard">' +
    (isHard ? "محدد كموضوع يحتاج تكراراً" : "إضافة لقائمة التكرار الصعب") +
    "</button></div>";
  openLightbox("مراجعة الموضوع " + t.titleAr, html);
  const lbBody = document.getElementById("lightboxBody");
  lbBody?.querySelectorAll(".flashcard").forEach((card) => {
    const toggleCard = () => {
      const ans = card.querySelector(".fc-ans");
      const hint = card.querySelector(".fc-hint");
      if (!ans) return;
      const nowHidden = ans.classList.toggle("hidden");
      card.setAttribute("aria-expanded", String(!nowHidden));
      if (hint) hint.textContent = nowHidden ? "اضغط هنا لإظهار المعنى" : "اضغط لإخفاء المعنى";
    };
    card.addEventListener("click", toggleCard);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleCard();
      }
    });
  });
  document.getElementById("lbMarkRevDone")?.addEventListener("click", function () {
    if (state.reviewCompletedTopics.indexOf(t.id) === -1) {
      state.reviewCompletedTopics.push(t.id);
    }
    saveState();
    this.textContent = "تمت مراجعة هذا الموضوع";
    showToast("تم حفظ تقدم مراجعة الموضوع");
  });
  document.getElementById("lbToggleHard")?.addEventListener("click", function () {
    const idx = state.reviewHardTopics.indexOf(t.id);
    if (idx === -1) {
      state.reviewHardTopics.push(t.id);
      this.textContent = "محدد كموضوع يحتاج تكراراً";
      showToast("أضيف إلى قائمة التكرار");
    } else {
      state.reviewHardTopics.splice(idx, 1);
      this.textContent = "إضافة لقائمة التكرار الصعب";
      showToast("أزيل من قائمة التكرار");
    }
    saveState();
  });
}

function openPageReviewLightbox(pageNum) {
  const pr = REVIEWS[pageNum];
  if (!pr) return;
  let html = "";
  if (pr.simpleWay) {
    html +=
      '<div style="padding:14px 16px; border-radius:12px; background:var(--turquoise-bg); border:1px solid rgba(13,148,136,0.3); margin-bottom:16px;"><div style="font-weight:800; color:var(--turquoise); margin-bottom:6px; font-size:0.95rem;">أبسط طريقة تفهم بيها زبدة الصفحة</div><div style="font-weight:600; color:var(--text-primary); line-height:2.05;">' +
      safeMarkHtml(pr.simpleWay) +
      "</div></div>";
  }
  html +=
    '<div style="padding:16px; border-radius:12px; background:var(--bg-canvas); border:1px solid var(--border-hairline); margin-bottom:16px;"><div style="font-weight:800; color:var(--navy); margin-bottom:10px;">الخلاصة الكاملة للصفحة ' +
    pageNum +
    '</div><ul style="padding-right:18px; display:flex; flex-direction:column; gap:10px; line-height:2.05;">';
  (pr.takeaways || []).forEach((item) => {
    html += "<li>" + safeMarkHtml(item) + "</li>";
  });
  html += "</ul></div>";
  html +=
    '<div style="padding:16px; border-radius:12px; background:var(--gold-bg); border:1px solid rgba(180,138,62,0.30);"><div style="font-weight:800; color:var(--gold); margin-bottom:8px;">مهم وراد بالامتحان في هذه الصفحة</div><ul style="padding-right:18px; display:flex; flex-direction:column; gap:9px; line-height:2.05;">';
  (pr.traps || []).forEach((tr) => {
    html += "<li>" + safeMarkHtml(tr) + "</li>";
  });
  html += "</ul></div>";
  openLightbox(pr.title, html);
}

const LEVEL_AR = {
  easy: "سهل",
  medium: "متوسط",
  hard: "صعب"
};

function buildExpHtml(q, selectedIdx) {
  const isOk = selectedIdx === q.correctIndex;
  let h =
    '<div style="font-weight:800; color:' +
    (isOk ? "#059669" : "#DC2626") +
    '; margin-bottom:6px;">' +
    (isOk ? "إجابة صحيحة أحسنت" : "إجابة خاطئة الصحيحة هي " + String.fromCharCode(65 + q.correctIndex)) +
    '</div><div style="margin-bottom:8px;"><strong>لماذا هي الصحيحة</strong> ' +
    esc(q.whyCorrectIq) +
    "</div>";
  if (q.whyWrongIq && q.whyWrongIq.length) {
    h +=
      '<div style="font-size:0.84rem; color:var(--text-secondary);"><strong>تحليل بقية الخيارات</strong><ul style="padding-right:18px; margin-top:4px;">';
    q.whyWrongIq.forEach((w, i) => {
      h += "<li><strong>" + String.fromCharCode(65 + i) + "</strong> " + esc(w) + "</li>";
    });
    h += "</ul></div>";
  }
  h +=
    '<div class="mcq-jump-row"><span style="font-size:0.82rem; font-weight:700; color:var(--text-muted);">تريد تراجع نص المعلومة وموضعها بالملزمة؟</span><button type="button" class="jump-source-btn" data-jump-src="' +
    esc(q.id) +
    '"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg><span>ارجع لدراسة موضع السؤال وجوابه صفحة ' +
    q.page +
    "</span></button></div>";
  return h;
}

function renderQuizCardsInto(mountEl, questions, titleContext) {
  if (!mountEl) return;
  if (!questions.length) {
    mountEl.innerHTML =
      '<div style="padding:20px; text-align:center; color:var(--text-muted);">لا توجد أسئلة مطابقة للتصفية الحالية</div>';
    return;
  }
  const scoreBox = document.createElement("div");
  scoreBox.style.cssText =
    "padding:12px 16px; border-radius:10px; background:var(--turquoise-bg); border:1px solid rgba(13,148,136,0.25); margin-bottom:16px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;";
  mountEl.innerHTML = "";
  mountEl.appendChild(scoreBox);

  const updateScore = () => {
    let ans = 0;
    let cor = 0;
    questions.forEach((q) => {
      const r = state.answeredMcqs[q.id];
      if (r) {
        ans++;
        if (r.correct) cor++;
      }
    });
    scoreBox.innerHTML =
      '<div style="font-weight:800; color:var(--navy);">نتيجتك في ' +
      esc(titleContext) +
      ' <span class="tabular-nums" style="color:var(--turquoise);">' +
      cor +
      " / " +
      questions.length +
      "</span> المُجاب " +
      ans +
      '</div><button type="button" class="btn-secondary" data-reset-quiz style="padding:6px 12px; font-size:0.8rem;">إعادة اختبار هذه المجموعة</button>';
    scoreBox.querySelector("[data-reset-quiz]")?.addEventListener("click", () => {
      questions.forEach((q) => {
        delete state.answeredMcqs[q.id];
      });
      saveState();
      renderQuizCardsInto(mountEl, questions, titleContext);
    });
  };

  questions.forEach((q, idx) => {
    const card = document.createElement("div");
    card.className = "mcq-card";
    const prev = state.answeredMcqs[q.id];
    let html =
      '<div class="mcq-meta">سؤال ' +
      (idx + 1) +
      " من " +
      questions.length +
      " صفحة " +
      q.page +
      " المستوى " +
      (LEVEL_AR[q.level] || q.level) +
      '</div><div class="mcq-question-en">' +
      esc(q.qEn) +
      '</div><div class="mcq-question-iq">' +
      esc(q.qIq) +
      '</div><div class="mcq-options">';
    q.options.forEach((opt, oi) => {
      let cls = "mcq-option-btn";
      if (prev) {
        if (oi === q.correctIndex) cls += " correct";
        else if (oi === prev.selected) cls += " wrong";
      }
      html +=
        '<button type="button" class="' +
        cls +
        '" data-oi="' +
        oi +
        '" ' +
        (prev ? "disabled" : "") +
        '><span class="mcq-opt-en">' +
        String.fromCharCode(65 + oi) +
        ". " +
        esc(opt) +
        '</span><span class="mcq-opt-iq">' +
        esc(q.optionsIq[oi]) +
        "</span></button>";
    });
    html +=
      '</div><div class="mcq-explanation ' +
      (prev ? "" : "hidden") +
      '">' +
      (prev ? buildExpHtml(q, prev.selected) : "") +
      "</div>";
    card.innerHTML = html;
    mountEl.appendChild(card);

    const bindJumpBtn = () => {
      card.querySelector("[data-jump-src]")?.addEventListener("click", () => {
        jumpToQuestionSource(q);
      });
    };
    if (prev) bindJumpBtn();

    card.querySelectorAll(".mcq-option-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = Number(btn.getAttribute("data-oi"));
        const ok = chosen === q.correctIndex;
        state.answeredMcqs[q.id] = {
          selected: chosen,
          correct: ok,
          ts: Date.now()
        };
        state.testHistory.push({
          id: q.id,
          page: q.page,
          topicId: q.topicId,
          correct: ok,
          ts: Date.now()
        });
        if (state.testHistory.length > 300) state.testHistory.shift();
        saveState();
        card.querySelectorAll(".mcq-option-btn").forEach((b2, bIdx) => {
          b2.disabled = true;
          if (bIdx === q.correctIndex) b2.classList.add("correct");
          else if (bIdx === chosen && !ok) b2.classList.add("wrong");
        });
        const exp = card.querySelector(".mcq-explanation");
        if (exp) {
          exp.innerHTML = buildExpHtml(q, chosen);
          exp.classList.remove("hidden");
          bindJumpBtn();
        }
        updateScore();
      });
    });
  });

  updateScore();
}

function openTopicQuizLightbox(topicId) {
  const res = findTopic(topicId);
  if (!res) return;
  const qs = QBANK.filter((q) => q.topicId === topicId);
  openLightbox("اختبار الموضوع " + res.topic.titleAr, '<div id="lbQuizHost"></div>');
  renderQuizCardsInto(document.getElementById("lbQuizHost"), qs, res.topic.titleAr);
}

function openPageQuizLightbox(pageNum) {
  const qs = QBANK.filter((q) => q.page === pageNum);
  openLightbox("جميع أسئلة الصفحة " + pageNum, '<div id="lbPageQuizHost"></div>');
  renderQuizCardsInto(document.getElementById("lbPageQuizHost"), qs, "الصفحة " + pageNum);
}

function goToPage(pageNum, skipScrollTop = false) {
  let target = pageNum;
  if (target < 1) target = 1;
  if (target > PAGES.length) target = PAGES.length;
  state.currentPage = target;
  saveState();
  renderLecturePage(target);
  if (!skipScrollTop) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function renderLecturePage(pageNum) {
  cleanupAllStudios();
  cleanupLiteralTranslator();
  const pageObj = PAGES.find((p) => p.pageNumber === pageNum) || PAGES[0];
  if (!pageObj) return;
  const pills = document.getElementById("pagePillsContainer");
  if (pills) {
    pills.innerHTML = PAGES.map((p) => {
      let cls = "page-step-btn";
      if (p.pageNumber === pageObj.pageNumber) cls += " active";
      else if (state.completedPages.indexOf(p.pageNumber) !== -1) cls += " completed";
      return '<button class="' + cls + '" data-nav-page="' + p.pageNumber + '">صفحة ' + p.pageNumber + "</button>";
    }).join("");
    pills.querySelectorAll("[data-nav-page]").forEach((b) => {
      b.addEventListener("click", () => goToPage(Number(b.getAttribute("data-nav-page"))));
    });
  }
  const prevBtn = document.getElementById("prevPageBtn");
  const nextBtn = document.getElementById("nextPageBtn");
  if (prevBtn) prevBtn.disabled = pageObj.pageNumber <= 1;
  if (nextBtn) nextBtn.disabled = pageObj.pageNumber >= PAGES.length;

  const isPageDone = state.completedPages.indexOf(pageObj.pageNumber) !== -1;
  let html =
    '<div class="page-banner"><div class="page-kicker">' +
    esc(pageObj.subtitle) +
    '</div><h2 class="page-title-ar">' +
    esc(pageObj.titleAr) +
    '</h2><div class="page-title-en">' +
    esc(pageObj.titleEn) +
    '</div><div class="page-toolbar"><div style="font-size:0.85rem; color:var(--text-muted); font-weight:700;">مواضيع هذه الصفحة ' +
    pageObj.topics.length +
    ' مواضيع مستقلة</div><button id="togglePageCompleteBtn" class="action-chip-btn ' +
    (isPageDone ? "active" : "") +
    '">' +
    (isPageDone ? "الصفحة مكتملة" : "تحديد الصفحة كمكتملة") +
    "</button></div></div>";

  pageObj.topics.forEach((t) => {
    const isTopicDone = state.completedTopics.indexOf(t.id) !== -1;
    const isBook = state.bookmarkedTopics.indexOf(t.id) !== -1;
    const cleanSimMeta = String(t.simTitle || "").trim();
    html +=
      '<article class="topic-section" id="topic-' +
      esc(t.id) +
      '"><div class="topic-header"><div><div class="topic-index">' +
      esc(t.indexLabel) +
      '</div><h3 class="topic-title-en">' +
      esc(t.titleEn) +
      '</h3><div class="topic-title-ar">' +
      esc(t.titleAr) +
      '</div></div><div class="topic-actions-inline"><button class="action-chip-btn ' +
      (isTopicDone ? "active" : "") +
      '" data-toggle-topic="' +
      esc(t.id) +
      '">' +
      (isTopicDone ? "مكتمل" : "تحديد كمكتمل") +
      '</button><button class="action-chip-btn ' +
      (isBook ? "bookmarked" : "") +
      '" data-toggle-book="' +
      esc(t.id) +
      '">' +
      (isBook ? "محفوظ للمراجعة" : "حفظ للمراجعة") +
      "</button></div></div>";

    t.segments.forEach((seg) => {
      html +=
        '<div class="segment-pair"><div class="en-block">' +
        seg.enHtml +
        '</div><div class="iq-block">' +
        seg.iqHtml +
        "</div></div>";
    });

    html +=
      '<div class="visual-section"><div class="visual-header"><div class="visual-title"><span>تذكرها بصرياً</span></div>' +
      (cleanSimMeta ? '<div class="visual-mode-meta">' + esc(cleanSimMeta) + "</div>" : "") +
      '</div><div class="visual-stage paper-canvas dark-capable" id="vis-' +
      esc(t.id) +
      '"></div></div>';

    html +=
      '<div class="topic-divider"></div><div class="topic-gate-actions"><button type="button" class="gate-btn" data-open-topic-rev="' +
      esc(t.id) +
      '"><span>مراجعة هذا الموضوع</span><span>&#8592;</span></button><button type="button" class="gate-btn quiz-gate" data-open-topic-quiz="' +
      esc(t.id) +
      '"><span>اختبر نفسك في هذا الموضوع</span><span>&#8592;</span></button></div></article>';
  });

  html +=
    '<div class="page-end-divider"><span>نهاية الصفحة ' +
    pageObj.pageNumber +
    " من " +
    PAGES.length +
    '</span></div><div class="page-gate-grid"><button type="button" class="page-gate-card" id="openPageRevGateBtn"><div><div style="font-weight:800; color:var(--navy); font-size:1.05rem;">مراجعة سريعة للصفحة ' +
    pageObj.pageNumber +
    '</div><div style="font-size:0.84rem; color:var(--text-muted);">خلاصة النقاط الذهبية ومهم وراد بالامتحان</div></div><span style="font-size:1.25rem; color:var(--turquoise);">&#8592;</span></button><button type="button" class="page-gate-card" id="openPageQuizGateBtn"><div><div style="font-weight:800; color:var(--navy); font-size:1.05rem;">جميع الأسئلة التي تخص هذه الصفحة</div><div style="font-size:0.84rem; color:var(--text-muted);">اختبار شامل لكل مواضيع الصفحة ' +
    pageObj.pageNumber +
    '</div></div><span style="font-size:1.25rem; color:var(--gold);">&#8592;</span></button></div>';

  const mount = document.getElementById("lecturePageMount");
  if (!mount) return;
  mount.innerHTML = html;

  pageObj.topics.forEach((t) => {
    const stage = document.getElementById("vis-" + t.id);
    if (stage) mountMediaStudio(stage, t);
  });

  document.getElementById("togglePageCompleteBtn")?.addEventListener("click", () => {
    const idx = state.completedPages.indexOf(pageObj.pageNumber);
    if (idx === -1) {
      state.completedPages.push(pageObj.pageNumber);
      pageObj.topics.forEach((t) => {
        if (state.completedTopics.indexOf(t.id) === -1) {
          state.completedTopics.push(t.id);
        }
      });
      showToast("تم تسجيل الصفحة " + pageObj.pageNumber + " كمكتملة");
    } else {
      state.completedPages.splice(idx, 1);
      showToast("تم إلغاء إكمال الصفحة " + pageObj.pageNumber);
    }
    saveState();
    renderLecturePage(pageObj.pageNumber);
  });

  mount.querySelectorAll("[data-toggle-topic]").forEach((b) => {
    b.addEventListener("click", () => {
      const tid = b.getAttribute("data-toggle-topic");
      if (!tid) return;
      const idx = state.completedTopics.indexOf(tid);
      if (idx === -1) {
        state.completedTopics.push(tid);
        showToast("تم حفظ إكمال الموضوع");
      } else {
        state.completedTopics.splice(idx, 1);
      }
      saveState();
      renderLecturePage(pageObj.pageNumber);
    });
  });

  mount.querySelectorAll("[data-toggle-book]").forEach((b) => {
    b.addEventListener("click", () => {
      const tid = b.getAttribute("data-toggle-book");
      if (!tid) return;
      const idx = state.bookmarkedTopics.indexOf(tid);
      if (idx === -1) {
        state.bookmarkedTopics.push(tid);
        showToast("تم حفظ الموضوع للمراجعة");
      } else {
        state.bookmarkedTopics.splice(idx, 1);
      }
      saveState();
      renderLecturePage(pageObj.pageNumber);
    });
  });

  mount.querySelectorAll("[data-open-topic-rev]").forEach((b) => {
    b.addEventListener("click", () => {
      const tid = b.getAttribute("data-open-topic-rev");
      if (tid) openTopicReviewLightbox(tid);
    });
  });

  mount.querySelectorAll("[data-open-topic-quiz]").forEach((b) => {
    b.addEventListener("click", () => {
      const tid = b.getAttribute("data-open-topic-quiz");
      if (tid) openTopicQuizLightbox(tid);
    });
  });

  document
    .getElementById("openPageRevGateBtn")
    ?.addEventListener("click", () => openPageReviewLightbox(pageObj.pageNumber));
  document
    .getElementById("openPageQuizGateBtn")
    ?.addEventListener("click", () => openPageQuizLightbox(pageObj.pageNumber));

  bindPairSync(mount);
  initEnglishLiteralTranslator(mount);
}

function bindPairSync(containerEl) {
  if (!containerEl) return;
  containerEl.querySelectorAll(".segment-pair").forEach((pairBox) => {
    const setPairState = (pid, active) => {
      if (!pid) return;
      pairBox.querySelectorAll('mark[data-pair="' + pid + '"]').forEach((el) => {
        el.classList.toggle("hl-pair-active", active);
      });
    };
    pairBox.querySelectorAll("mark[data-pair]").forEach((mk) => {
      const pid = mk.getAttribute("data-pair");
      mk.addEventListener("mouseenter", () => setPairState(pid, true));
      mk.addEventListener("mouseleave", () => setPairState(pid, false));
      mk.addEventListener("click", () => {
        if (Date.now() - (window.__lastEnRangeSelectAt || 0) < 400) return;
        const on = !mk.classList.contains("hl-pair-active");
        pairBox.querySelectorAll("mark.hl-pair-active").forEach((x) => x.classList.remove("hl-pair-active"));
        setPairState(pid, on);
      });
    });
  });
}

const EN_BLOCK_TAGS = new Set(["H3", "H4", "P", "LI", "TR", "TH", "TD", "DIV"]);
const EN_NON_TERMINATOR_RE = /(?:^|[\s(\["'])(?:e\.g|i\.e|vs|etc|dr|fig|no|approx|max|min|c\.c|prof|\d+|[a-c])$/i;
const EN_TOKEN_SPLIT_RE = /(C\.C|[A-Za-z0-9'\u2019]+(?:-[A-Za-z0-9'\u2019]+)*)/;
const EN_TOKEN_EXACT_RE = /^(?:C\.C|[A-Za-z0-9'\u2019]+(?:-[A-Za-z0-9'\u2019]+)*)$/;

function tokenizeEnBlockWords(enBlock) {
  let sentenceIdx = 0;
  let wordIdx = 0;
  let hasWordsInSentence = false;
  let ctxBuffer = "";

  const advanceSentence = () => {
    if (hasWordsInSentence) {
      sentenceIdx += 1;
      hasWordsInSentence = false;
      ctxBuffer = "";
    }
  };

  const walk = (node) => {
    if (!node) return;
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node;
      if (el.classList.contains("en-literal-bar")) return;
      const tag = el.tagName;
      if (tag === "BR" || tag === "HR") {
        advanceSentence();
        return;
      }
      const isBlock = el !== enBlock && EN_BLOCK_TAGS.has(tag);
      if (isBlock) advanceSentence();
      const children = Array.from(el.childNodes);
      for (const ch of children) walk(ch);
      if (isBlock) advanceSentence();
      return;
    }
    if (node.nodeType !== Node.TEXT_NODE) return;
    const raw = node.nodeValue || "";
    if (!raw) return;
    const parts = raw.split(EN_TOKEN_SPLIT_RE);
    const hasToken = parts.some((p) => p && EN_TOKEN_EXACT_RE.test(p));
    if (!hasToken && !/[.?!]/.test(raw)) {
      ctxBuffer = (ctxBuffer + raw).slice(-80);
      return;
    }
    const frag = document.createDocumentFragment();
    let changed = false;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      if (EN_TOKEN_EXACT_RE.test(part)) {
        changed = true;
        const sp = document.createElement("span");
        sp.className = "en-word";
        sp.setAttribute("data-sidx", String(sentenceIdx));
        sp.setAttribute("data-widx", String(wordIdx));
        sp.textContent = part;
        frag.appendChild(sp);
        wordIdx += 1;
        hasWordsInSentence = true;
        ctxBuffer = (ctxBuffer + part).slice(-80);
      } else {
        frag.appendChild(document.createTextNode(part));
        for (let k = 0; k < part.length; k++) {
          const ch = part[k];
          if (ch === "." || ch === "?" || ch === "!") {
            const nextCh = part[k + 1];
            const boundaryAfter = !nextCh || !/[A-Za-z0-9]/.test(nextCh);
            if (boundaryAfter) {
              const isAbbr = ch === "." && EN_NON_TERMINATOR_RE.test(ctxBuffer);
              ctxBuffer = (ctxBuffer + ch).slice(-80);
              if (!isAbbr) {
                advanceSentence();
                continue;
              }
            } else {
              ctxBuffer = (ctxBuffer + ch).slice(-80);
            }
          } else {
            ctxBuffer = (ctxBuffer + ch).slice(-80);
          }
        }
      }
    }
    if (changed && node.parentNode) {
      node.parentNode.replaceChild(frag, node);
    }
  };
  walk(enBlock);
}

function doesRangeSelectWord(range, wordEl) {
  if (!range || range.collapsed || !wordEl) return false;
  const walker = document.createTreeWalker(wordEl, NodeFilter.SHOW_TEXT, null);
  let textNode;
  while ((textNode = walker.nextNode())) {
    const len = textNode.nodeValue ? textNode.nodeValue.length : 0;
    if (!len) continue;
    const startsHere = range.startContainer === textNode;
    const endsHere = range.endContainer === textNode;
    if (startsHere && endsHere) {
      if (range.endOffset > range.startOffset) return true;
      continue;
    }
    try {
      if (startsHere) {
        if (range.startOffset < len && range.isPointInRange(textNode, len)) return true;
        continue;
      }
      if (endsHere) {
        if (range.endOffset > 0 && range.isPointInRange(textNode, 0)) return true;
        continue;
      }
      if (range.isPointInRange(textNode, 0) && range.isPointInRange(textNode, len)) {
        return true;
      }
    } catch {
    }
  }
  return false;
}

let activeLiteralCleanup = null;

function cleanupLiteralTranslator() {
  if (activeLiteralCleanup) {
    activeLiteralCleanup();
    activeLiteralCleanup = null;
  }
  document.querySelectorAll(".en-literal-bar").forEach((b) => b.remove());
  document.querySelectorAll(".en-word.en-word-selected").forEach((w) => {
    w.classList.remove("en-word-selected");
  });
}

function initEnglishLiteralTranslator(mountEl) {
  cleanupLiteralTranslator();
  if (!mountEl) return;
  const enBlocks = Array.from(mountEl.querySelectorAll(".en-block"));
  if (!enBlocks.length) return;
  enBlocks.forEach((block) => {
    block.classList.add("en-interactive");
    tokenizeEnBlockWords(block);
  });

  const barEl = document.createElement("div");
  barEl.className = "en-literal-bar hidden";
  barEl.setAttribute("role", "dialog");
  barEl.setAttribute("aria-label", "الترجمة الحرفية الفصيحة");
  barEl.innerHTML = `
    <span class="en-literal-caret" aria-hidden="true"></span>
    <div class="en-literal-head">
      <div class="en-literal-meta">
        <span class="en-literal-tag" data-lit-tag>ترجمة حرفية فصحى</span>
        <span class="en-literal-src ltr" data-lit-src></span>
      </div>
      <div class="en-literal-actions">
        <button type="button" class="en-literal-sent-btn hidden" data-lit-expand>توسيع للجملة كاملة</button>
        <button type="button" class="en-literal-close" data-lit-close aria-label="إغلاق">&times;</button>
      </div>
    </div>
    <div class="en-literal-ar" data-lit-ar></div>
  `;

  const tagEl = barEl.querySelector("[data-lit-tag]");
  const srcEl = barEl.querySelector("[data-lit-src]");
  const arEl = barEl.querySelector("[data-lit-ar]");
  const expandBtn = barEl.querySelector("[data-lit-expand]");
  const closeBtn = barEl.querySelector("[data-lit-close]");
  const caretEl = barEl.querySelector(".en-literal-caret");

  let currentBlock = null;
  let activeWordEl = null;
  let activeSentenceWords = [];
  let sentenceExpanded = false;
  let selTimer = 0;

  const clearSelectedWords = () => {
    document.querySelectorAll(".en-word.en-word-selected").forEach((w) => {
      w.classList.remove("en-word-selected");
    });
  };

  const hideBar = () => {
    barEl.classList.add("hidden");
    clearSelectedWords();
    currentBlock = null;
    activeWordEl = null;
    activeSentenceWords = [];
    sentenceExpanded = false;
  };

  const showBar = (block, anchorRect, srcText, label, isFullSentence, canToggleSentence) => {
    const translated = lookupLiteralSelection(srcText, isFullSentence);
    if (!translated) return;
    if (barEl.parentElement !== block) {
      block.appendChild(barEl);
    }
    currentBlock = block;
    tagEl.textContent = label;
    srcEl.textContent = srcText.length > 74 ? srcText.slice(0, 71) + "..." : srcText;
    arEl.textContent = translated;
    if (canToggleSentence) {
      expandBtn.classList.remove("hidden");
      expandBtn.textContent = sentenceExpanded ? "الكلمة فقط" : "توسيع للجملة كاملة";
    } else {
      expandBtn.classList.add("hidden");
    }
    barEl.classList.remove("hidden");
    const hostRect = block.getBoundingClientRect();
    const barW = Math.min(460, Math.max(220, hostRect.width - 20));
    barEl.style.width = barW + "px";
    const anchorCenterX = (anchorRect.left + anchorRect.right) * 0.5 - hostRect.left;
    const clampedLeft = Math.max(10, Math.min(hostRect.width - barW - 10, anchorCenterX - barW * 0.5));
    const topPos = anchorRect.bottom - hostRect.top + 9;
    barEl.style.left = Math.round(clampedLeft) + "px";
    barEl.style.top = Math.round(topPos) + "px";
    const caretLeft = Math.max(14, Math.min(barW - 22, anchorCenterX - clampedLeft - 5));
    caretEl.style.left = Math.round(caretLeft) + "px";
  };

  barEl.addEventListener("pointerdown", (e) => e.stopPropagation());
  barEl.addEventListener("click", (e) => e.stopPropagation());
  closeBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    hideBar();
    window.getSelection()?.removeAllRanges();
  });

  expandBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!currentBlock || !activeWordEl || !activeSentenceWords.length) return;
    if (!sentenceExpanded) {
      sentenceExpanded = true;
      clearSelectedWords();
      activeSentenceWords.forEach((w) => w.classList.add("en-word-selected"));
      const fullSentenceText = activeSentenceWords.map((w) => w.textContent || "").join(" ");
      const lastWord = activeSentenceWords[activeSentenceWords.length - 1] || activeWordEl;
      showBar(
        currentBlock,
        lastWord.getBoundingClientRect(),
        fullSentenceText,
        "ترجمة حرفية للجملة",
        true,
        true
      );
    } else {
      sentenceExpanded = false;
      clearSelectedWords();
      activeWordEl.classList.add("en-word-selected");
      const wordText = (activeWordEl.textContent || "").trim();
      showBar(
        currentBlock,
        activeWordEl.getBoundingClientRect(),
        wordText,
        "ترجمة حرفية للكلمة",
        false,
        true
      );
    }
  });

  const getSentenceWordsFor = (wordEl, block) => {
    const sidx = wordEl.getAttribute("data-sidx");
    if (!sidx) return [wordEl];
    return Array.from(block.querySelectorAll('.en-word[data-sidx="' + sidx + '"]'));
  };

  const openSingleWord = (wordEl, block) => {
    clearSelectedWords();
    wordEl.classList.add("en-word-selected");
    activeWordEl = wordEl;
    sentenceExpanded = false;
    activeSentenceWords = getSentenceWordsFor(wordEl, block);
    const wordText = (wordEl.textContent || "").trim();
    const canExpand = activeSentenceWords.length > 1;
    showBar(
      block,
      wordEl.getBoundingClientRect(),
      wordText,
      "ترجمة حرفية للكلمة",
      false,
      canExpand
    );
  };

  const handleRangeSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const rawStr = (sel.toString() || "").trim();
    if (!rawStr) return;
    const anchorEl =
      range.commonAncestorContainer.nodeType === Node.TEXT_NODE
        ? range.commonAncestorContainer.parentElement
        : range.commonAncestorContainer;
    const block = anchorEl?.closest?.(".en-block");
    if (!block || !mountEl.contains(block)) return;
    if (anchorEl?.closest?.(".en-literal-bar")) return;
    const allBlockWords = Array.from(block.querySelectorAll(".en-word"));
    const captured = allBlockWords.filter((w) => doesRangeSelectWord(range, w));
    if (!captured.length) return;
    window.__lastEnRangeSelectAt = Date.now();
    const anchorRect = captured[captured.length - 1].getBoundingClientRect();
    try {
      sel.removeAllRanges();
    } catch {
    }
    if (captured.length === 1) {
      openSingleWord(captured[0], block);
      return;
    }
    clearSelectedWords();
    captured.forEach((w) => w.classList.add("en-word-selected"));
    activeWordEl = null;
    activeSentenceWords = [];
    sentenceExpanded = false;
    const firstSidx = captured[0].getAttribute("data-sidx");
    const sameSentence = captured.every((w) => w.getAttribute("data-sidx") === firstSidx);
    const fullSentCount = sameSentence && firstSidx
      ? block.querySelectorAll('.en-word[data-sidx="' + firstSidx + '"]').length
      : 0;
    const coversWholeSentence = sameSentence && fullSentCount > 0 && captured.length === fullSentCount;
    const joined = captured.map((w) => w.textContent || "").join(" ").trim();
    const label = coversWholeSentence ? "ترجمة حرفية للجملة" : "ترجمة حرفية فصحى";
    showBar(block, anchorRect, joined, label, coversWholeSentence, false);
  };

  const onPointerSelectEnd = () => {
    window.clearTimeout(selTimer);
    selTimer = window.setTimeout(handleRangeSelection, 24);
  };

  const onBlockClick = (e) => {
    if (e.target.closest(".en-literal-bar")) return;
    if (Date.now() - (window.__lastEnRangeSelectAt || 0) < 400) return;
    const wordEl = e.target.closest(".en-word");
    const block = e.currentTarget;
    if (!wordEl || !block.contains(wordEl)) {
      hideBar();
      return;
    }
    openSingleWord(wordEl, block);
  };

  enBlocks.forEach((block) => {
    block.addEventListener("click", onBlockClick);
    block.addEventListener("mouseup", onPointerSelectEnd);
    block.addEventListener("touchend", onPointerSelectEnd);
  });

  const onDocPointerDown = (e) => {
    if (barEl.classList.contains("hidden")) return;
    if (e.target.closest(".en-literal-bar") || e.target.closest(".en-block")) return;
    hideBar();
  };

  const onDocKeyDown = (e) => {
    if (e.key === "Escape") hideBar();
  };

  document.addEventListener("pointerdown", onDocPointerDown);
  document.addEventListener("keydown", onDocKeyDown);

  activeLiteralCleanup = () => {
    window.clearTimeout(selTimer);
    enBlocks.forEach((block) => {
      block.removeEventListener("click", onBlockClick);
      block.removeEventListener("mouseup", onPointerSelectEnd);
      block.removeEventListener("touchend", onPointerSelectEnd);
    });
    document.removeEventListener("pointerdown", onDocPointerDown);
    document.removeEventListener("keydown", onDocKeyDown);
  };
}

function renderFocusedReviewView() {
  const host = document.getElementById("viewReview");
  if (!host) return;
  const activeFilter = host.getAttribute("data-hyfilter") || "all";
  const filtered = HIGH_YIELD.filter((item) => {
    if (activeFilter === "all") return true;
    if (activeFilter === "traps") return Boolean(item.isTrap);
    return String(item.page) === activeFilter;
  });
  const trapCount = HIGH_YIELD.filter((item) => item.isTrap).length;

  let h =
    '<div class="workspace-panel hy-workspace">' +
    '<div class="hy-header">' +
    '<div>' +
    '<div class="hy-kicker">مراجعة شاملة ومركزة لكل مواضيع المحاضرة من الصفحة 1 إلى ' +
    PAGES.length +
    '</div>' +
    '<h2 class="hy-title">المراجعة المركزة الذهبية</h2>' +
    '<p class="hy-subtitle">تغطية مركزة وشاملة ومبسطة جداً لأهم ما يأتي بالامتحان من جميع الصفحات الـ ' +
    PAGES.length +
    '. اقرأ النص الإنكليزي مع الترجمة الحرفية الفصحى بالضغط على أي كلمة أو تظليل أي جملة ثم الشرح العراقي المبسط بنفس الطبقات اللونية</p>' +
    '</div>' +
    '<button type="button" class="btn-primary" id="hyJumpCardsBtn" style="white-space:nowrap;">انزل مباشرة للنقاط المركزة ' +
    filtered.length +
    ' نقطة</button>' +
    '</div>' +
    '<div class="hy-motivate-stage">' +
    '<div class="hy-halo hy-halo-gold" aria-hidden="true"></div>' +
    '<div class="hy-halo hy-halo-teal" aria-hidden="true"></div>' +
    '<div class="hy-halo hy-halo-sky" aria-hidden="true"></div>' +
    '<div class="hy-glass-panel">' +
    '<p>إذا قارئ المادة <span class="hy-hl-teal">فوت سالم</span> هاي مراجعة شاملة إن شاء الله أكثر الأشياء المهمة<br />وإذا ما قاري المادة زين هاي مراجعة تلملم بيها روحك وتضبط وضعك<br />ما قاري صارت عندك ظروف صحية <span class="hy-hl-gold">اقرا وتوكل على الله</span> وإن شاء الله رب العالمين يبارك بسعيك</p>' +
    '</div>' +
    '<div class="hy-glass-panel">' +
    '<p>إذا تأخرت في دراسة المادة أو ضاق بك الوقت قبل الامتحان فابدأ مباشرة بالنقاط الأساسية هنا</p>' +
    '<div class="hy-panel-divider" aria-hidden="true"><span></span><i></i><span></span></div>' +
    '<p>ركّز على الفهم السليم للأفكار الرئيسة والمقارنات والأرقام المهمة خطوة بخطوة حتى تدخل الامتحان بثقة واستعداد</p>' +
    '</div>' +
    '<div class="hy-glass-panel hy-royal-panel">' +
    '<p>وتذكر أن الامتحان مو نهاية الدنيا بس هو مسؤوليتك بهالمرحلة فلا تضيّع آخر فرصة بإيدك. رب العالمين ما يضيّع تعب إنسان سعى بصدق. شد حيلك وخلّي أفعالك اليوم تحچي عنك باچر</p>' +
    '<div class="hy-dua-box">الله يوفقك ويكتبلك فرحة تنسيك كل التعب</div>' +
    '</div>' +
    '<div class="hy-motivate-note-bar"><strong>ملاحظة</strong> هاي المراجعة مكملة لدراسة المادة ومو بديلة عنها ولا تغني عن قراءتها. لكن نعرف أكو أشخاص حالتهم وظروفهم ما سمحتلهم يكملون دراسة المنهج بالشكل المطلوب ولهذا حاولنا نخلي هاي المراجعة عون إلهم حتى يلملمون أكبر قدر ممكن من المعلومات. الله يوفق الجميع ويبارك بسعيهم</div>' +
    '</div>' +
    '<div class="hy-quran-frame" aria-label="بسم الله الرحمن الرحيم وقل ربي زدني علما">' +
    '<svg class="hy-quran-shamsa" viewBox="0 0 200 200" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="100" cy="100" r="88"/><circle cx="100" cy="100" r="68"/><polygon points="100,12 124,76 188,100 124,124 100,188 76,124 12,100 76,76"/><polygon points="38,38 100,64 162,38 136,100 162,162 100,136 38,162 64,100"/><circle cx="100" cy="100" r="32"/></g></svg>' +
    '<svg class="hy-quran-corner top-right" viewBox="0 0 48 48" aria-hidden="true"><path d="M4 4h28v4H8v28H4V4zm10 10h16v3H17v13h-3V14z" fill="currentColor"/><circle cx="38" cy="10" r="2.2" fill="currentColor"/><circle cx="10" cy="38" r="2.2" fill="currentColor"/></svg>' +
    '<svg class="hy-quran-corner top-left" viewBox="0 0 48 48" aria-hidden="true"><path d="M44 4H16v4h24v28h4V4zM34 14H18v3h13v13h3V14z" fill="currentColor"/><circle cx="10" cy="10" r="2.2" fill="currentColor"/><circle cx="38" cy="38" r="2.2" fill="currentColor"/></svg>' +
    '<svg class="hy-quran-corner bottom-right" viewBox="0 0 48 48" aria-hidden="true"><path d="M4 44h28v-4H8V12H4v32zm10-10h16v-3H17V18h-3v16z" fill="currentColor"/><circle cx="38" cy="38" r="2.2" fill="currentColor"/><circle cx="10" cy="10" r="2.2" fill="currentColor"/></svg>' +
    '<svg class="hy-quran-corner bottom-left" viewBox="0 0 48 48" aria-hidden="true"><path d="M44 44H16v-4h24V12h4v32zM34 34H18v-3h13V18h3v16z" fill="currentColor"/><circle cx="10" cy="38" r="2.2" fill="currentColor"/><circle cx="38" cy="10" r="2.2" fill="currentColor"/></svg>' +
    '<div class="hy-quran-inner-arch">' +
    '<div class="hy-quran-ornament-line" aria-hidden="true"><span></span><i></i><span></span></div>' +
    '<div class="hy-quran-bismillah">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</div>' +
    '<div class="hy-quran-ayah">﴿ وَقُل رَّبِّ زِدْنِي عِلْمًا ﴾</div>' +
    '<div class="hy-quran-ornament-line" aria-hidden="true"><span></span><i></i><span></span></div>' +
    '</div>' +
    '</div>' +
    '<div class="legend-bar" style="margin-bottom:18px;">' +
    '<div style="font-size:0.84rem; font-weight:800; color:var(--navy);">دليل الطبقات اللونية متطابق بين الإنكليزي والعراقي</div>' +
    '<div class="legend-items">' +
    '<span class="legend-item"><span class="legend-swatch" style="background:var(--hl-def)"></span>تعاريف</span>' +
    '<span class="legend-item"><span class="legend-swatch" style="background:var(--hl-func)"></span>وظائف ومميزات</span>' +
    '<span class="legend-item"><span class="legend-swatch" style="background:var(--hl-cause)"></span>أسباب ودواعي</span>' +
    '<span class="legend-item"><span class="legend-swatch" style="background:var(--hl-warn)"></span>أعراض ومساوئ</span>' +
    '<span class="legend-item"><span class="legend-swatch" style="background:var(--hl-class)"></span>تصنيفات</span>' +
    '<span class="legend-item"><span class="legend-swatch" style="background:var(--hl-diff)"></span>فروقات</span>' +
    '<span class="legend-item"><span class="legend-swatch" style="background:var(--hl-num)"></span>أرقام مهمة</span>' +
    '<span class="legend-item"><span class="legend-swatch" style="background:var(--hl-exam)"></span>مهم للامتحان</span>' +
    '<span class="legend-item"><span class="legend-swatch legend-swatch-explain"></span>الشرح</span>' +
    '</div>' +
    '</div>' +
    '<div class="hy-filters">' +
    '<button type="button" class="hy-filter-btn ' +
    (activeFilter === "all" ? "active" : "") +
    '" data-hy-filter="all">المراجعة الشاملة <span class="tabular-nums">' +
    HIGH_YIELD.length +
    '</span></button>' +
    PAGES.map(
      (p) =>
        '<button type="button" class="hy-filter-btn ' +
        (activeFilter === String(p.pageNumber) ? "active" : "") +
        '" data-hy-filter="' +
        p.pageNumber +
        '">صفحة ' +
        p.pageNumber +
        "</button>"
    ).join("") +
    '<button type="button" class="hy-filter-btn hy-trap-filter ' +
    (activeFilter === "traps" ? "active" : "") +
    '" data-hy-filter="traps">مهم وراد بالامتحان <span class="tabular-nums">' +
    trapCount +
    "</span></button>" +
    "</div>";

  h += '<div id="hyCardsStart" class="hy-grid">';
  filtered.forEach((item, idx) => {
    h +=
      '<article class="hy-card">' +
      '<div class="hy-card-head">' +
      '<div class="hy-badges">' +
      '<span class="hy-page-badge">صفحة ' +
      item.page +
      '</span>' +
      '<span class="hy-cat-badge">' +
      esc(item.category) +
      '</span>' +
      '<span class="hy-rank-badge ' +
      (item.isTrap ? "is-trap" : "") +
      '">' +
      esc(item.rankLabel) +
      '</span>' +
      '</div>' +
      '<div class="hy-num-tag tabular-nums">#' +
      String(idx + 1).padStart(2, "0") +
      '</div>' +
      '</div>' +
      '<div class="hy-titles">' +
      '<h3 class="hy-card-title-ar">' +
      esc(item.titleAr) +
      '</h3>' +
      '<div class="hy-card-title-en ltr">' +
      esc(item.titleEn) +
      '</div>' +
      '</div>' +
      '<div class="hy-literal-tip">اضغط على أي كلمة إنكليزية أو ظلّل جملة للترجمة الحرفية الفصحى فوراً</div>' +
      '<div class="segment-pair hy-segment-pair">' +
      '<div class="en-block">' +
      item.enHtml +
      '</div>' +
      '<div class="iq-block">' +
      item.iqHtml +
      '</div>' +
      '</div>' +
      '<div class="hy-card-footer">' +
      '<button type="button" class="hy-action-btn primary" data-hy-jump="' +
      esc(item.id) +
      '">موضعها بالملزمة</button>' +
      '<button type="button" class="hy-action-btn" data-hy-quiz="' +
      esc(item.topicId) +
      '">اختبر بهذا الموضوع</button>' +
      '</div>' +
      '</article>';
  });
  h += "</div></div>";

  host.innerHTML = h;
  bindPairSync(host);
  initEnglishLiteralTranslator(host);

  document.getElementById("hyJumpCardsBtn")?.addEventListener("click", () => {
    document.getElementById("hyCardsStart")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  host.querySelectorAll("[data-hy-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      host.setAttribute("data-hyfilter", btn.getAttribute("data-hy-filter") || "all");
      renderFocusedReviewView();
      document.getElementById("hyCardsStart")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  host.querySelectorAll("[data-hy-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const hid = btn.getAttribute("data-hy-jump");
      const found = HIGH_YIELD.find((x) => x.id === hid);
      if (found) jumpToQuestionSource(found);
    });
  });

  host.querySelectorAll("[data-hy-quiz]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tid = btn.getAttribute("data-hy-quiz");
      if (tid) openTopicQuizLightbox(tid);
    });
  });
}

function renderQbankView() {
  const host = document.getElementById("viewQbank");
  if (!host) return;
  const fPage = host.getAttribute("data-fpage") || "all";
  const fLevel = host.getAttribute("data-flevel") || "all";
  const fStatus = host.getAttribute("data-fstatus") || "all";
  const shuffleOn = host.getAttribute("data-shuffle") === "1";

  let list = QBANK.filter((q) => {
    if (fPage !== "all" && String(q.page) !== fPage) return false;
    if (fLevel !== "all" && q.level !== fLevel) return false;
    const rec = state.answeredMcqs[q.id];
    if (fStatus === "unanswered" && rec) return false;
    if (fStatus === "wrong" && (!rec || rec.correct)) return false;
    return true;
  });

  if (shuffleOn) {
    list = list.slice().sort(() => Math.random() - 0.5);
  }

  const totalAns = Object.keys(state.answeredMcqs).length;
  const totalCor = Object.keys(state.answeredMcqs).filter((k) => state.answeredMcqs[k].correct).length;

  const h =
    '<div class="workspace-panel"><div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:12px; align-items:center;"><div><h2 style="font-size:1.5rem; font-weight:800; color:var(--navy);">بنك الأسئلة الطبي الشامل</h2><p style="color:var(--text-secondary);">' +
    QBANK.length +
    ' سؤال MCQ مترجم مع تحليل تفصيلي لكل خيار صح أو خطأ وزر للرجوع لمكان السؤال</p></div><div style="padding:10px 16px; border-radius:10px; background:var(--turquoise-bg); font-weight:800; color:var(--navy);">الإجمالي <span class="tabular-nums" style="color:var(--turquoise);">' +
    totalCor +
    " / " +
    totalAns +
    '</span> صحيحة</div></div><div class="filter-grid"><select id="qbPage" class="select-input"><option value="all">كل الصفحات 1 إلى ' +
    PAGES.length +
    "</option>" +
    PAGES.map(
      (p) =>
        '<option value="' +
        p.pageNumber +
        '" ' +
        (fPage === String(p.pageNumber) ? "selected" : "") +
        ">صفحة " +
        p.pageNumber +
        "</option>"
    ).join("") +
    '</select><select id="qbLevel" class="select-input"><option value="all">كل المستويات</option>' +
    Object.keys(LEVEL_AR)
      .map(
        (lv) =>
          '<option value="' +
          lv +
          '" ' +
          (fLevel === lv ? "selected" : "") +
          ">" +
          LEVEL_AR[lv] +
          "</option>"
      )
      .join("") +
    '</select><select id="qbStatus" class="select-input"><option value="all" ' +
    (fStatus === "all" ? "selected" : "") +
    '>كل الأسئلة</option><option value="unanswered" ' +
    (fStatus === "unanswered" ? "selected" : "") +
    '>غير المحلولة فقط</option><option value="wrong" ' +
    (fStatus === "wrong" ? "selected" : "") +
    '>الأخطاء السابقة للمراجعة</option></select><button id="qbShuffleBtn" class="btn-secondary">' +
    (shuffleOn ? "خلط عشوائي مفعل" : "خلط عشوائي للأسئلة") +
    '</button></div><div id="qbQuestionsHost"></div></div>';

  host.innerHTML = h;
  renderQuizCardsInto(document.getElementById("qbQuestionsHost"), list, "البنك المصفى");

  document.getElementById("qbPage")?.addEventListener("change", (e) => {
    host.setAttribute("data-fpage", e.target.value);
    renderQbankView();
  });
  document.getElementById("qbLevel")?.addEventListener("change", (e) => {
    host.setAttribute("data-flevel", e.target.value);
    renderQbankView();
  });
  document.getElementById("qbStatus")?.addEventListener("change", (e) => {
    host.setAttribute("data-fstatus", e.target.value);
    renderQbankView();
  });
  document.getElementById("qbShuffleBtn")?.addEventListener("click", () => {
    host.setAttribute("data-shuffle", shuffleOn ? "0" : "1");
    renderQbankView();
  });
}

function openSearchLightbox() {
  const html =
    '<div class="search-input-wrap"><input id="smartSearchInput" class="text-input" type="search" placeholder="ابحث بالعربي أو الإنجليزي مثل Angle Tweed IPR Overbite Curve of Spee ICW Canine Pericoronitis" autofocus /></div><div id="smartSearchResults" style="color:var(--text-muted); font-size:0.9rem;">اكتب أي مصطلح علمي أو كلمة للبحث الفوري في كل صفحات المحاضرة الـ 12</div>';
  openLightbox("البحث الذكي في ملزمة قلع الأسنان في تقويم الأسنان Teeth Extraction in Orthodontics", html);
  const inp = document.getElementById("smartSearchInput");
  const resBox = document.getElementById("smartSearchResults");
  if (!inp || !resBox) return;

  inp.addEventListener("input", () => {
    const q = inp.value.trim().toLowerCase();
    if (!q) {
      resBox.innerHTML = "اكتب أي كلمة مفتاحية للبحث السريع";
      return;
    }
    const matches = [];
    PAGES.forEach((p) => {
      p.topics.forEach((t) => {
        const blob = (
          t.titleEn +
          " " +
          t.titleAr +
          " " +
          t.segments.map((s) => stripHtml(s.enHtml) + " " + stripHtml(s.iqHtml)).join(" ")
        ).toLowerCase();
        if (blob.indexOf(q) !== -1) matches.push({ page: p.pageNumber, topic: t });
      });
    });
    if (!matches.length) {
      resBox.innerHTML = "لا توجد نتائج مطابقة لهذا المصطلح";
      return;
    }
    resBox.innerHTML = matches
      .map(
        (m) =>
          '<button type="button" class="search-result-item" data-sjump-page="' +
          m.page +
          '" data-sjump-topic="' +
          esc(m.topic.id) +
          '"><div style="font-size:0.78rem; color:var(--turquoise); font-weight:800;">صفحة ' +
          m.page +
          '</div><div class="ltr" style="font-weight:800; color:var(--navy);">' +
          esc(m.topic.titleEn) +
          '</div><div style="font-size:0.86rem; color:var(--text-secondary);">' +
          esc(m.topic.titleAr) +
          "</div></button>"
      )
      .join("");
    resBox.querySelectorAll("[data-sjump-page]").forEach((b) => {
      b.addEventListener("click", () => {
        const pn = Number(b.getAttribute("data-sjump-page"));
        const tid = b.getAttribute("data-sjump-topic");
        closeLightbox();
        switchView("lecture", true);
        goToPage(pn, true);
        window.setTimeout(() => {
          const el = document.getElementById("topic-" + tid);
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 150);
      });
    });
  });
}

function animateHeroCounters() {
  const totalTopics = PAGES.reduce((acc, p) => acc + p.topics.length, 0);
  const pEl = document.getElementById("cntPages");
  const tEl = document.getElementById("cntTopics");
  const sEl = document.getElementById("cntSlides");
  const qEl = document.getElementById("cntQuestions");
  if (pEl) pEl.setAttribute("data-counter", String(PAGES.length));
  if (tEl) tEl.setAttribute("data-counter", String(totalTopics));
  if (sEl) sEl.setAttribute("data-counter", String(PAGES.length));
  if (qEl) qEl.setAttribute("data-counter", String(QBANK.length));
  document.querySelectorAll("[data-counter]").forEach((el) => {
    const target = Number(el.getAttribute("data-counter")) || 0;
    let cur = 0;
    const step = Math.max(1, Math.ceil(target / 24));
    const timer = window.setInterval(() => {
      cur += step;
      if (cur >= target) {
        el.textContent = String(target);
        window.clearInterval(timer);
      } else {
        el.textContent = String(cur);
      }
    }, 22);
  });
}

function boot() {
  document.getElementById("gh-static-css")?.remove();
  loadState();
  animateHeroCounters();
  updateGlobalProgressUI();
  document.getElementById("openDrawerBtn")?.addEventListener("click", openDrawer);
  document.getElementById("closeDrawerBtn")?.addEventListener("click", closeDrawer);
  document.getElementById("drawerBackdrop")?.addEventListener("click", closeDrawer);
  document.getElementById("openSearchBtn")?.addEventListener("click", openSearchLightbox);
  document.getElementById("themeToggleBtn")?.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
    saveState();
  });
  document.getElementById("lightboxCloseBtn")?.addEventListener("click", closeLightbox);
  document.getElementById("lightboxOverlay")?.addEventListener("click", function (e) {
    if (e.target === this) closeLightbox();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeLightbox();
      closeDrawer();
    }
  });
  document.querySelectorAll(".nav-tab").forEach((b) => {
    b.addEventListener("click", () => switchView(b.getAttribute("data-view") || "lecture"));
  });
  document.querySelectorAll("[data-drawer-view]").forEach((b) => {
    b.addEventListener("click", () => {
      closeDrawer();
      switchView(b.getAttribute("data-drawer-view") || "lecture");
    });
  });
  document.getElementById("prevPageBtn")?.addEventListener("click", () => goToPage(state.currentPage - 1));
  document.getElementById("nextPageBtn")?.addEventListener("click", () => goToPage(state.currentPage + 1));
  document.getElementById("resumeStudyBtn")?.addEventListener("click", () => {
    switchView("lecture", true);
    document.getElementById("lecturePageMount")?.scrollIntoView({ behavior: "smooth" });
  });
  document.getElementById("quickGoReviewBtn")?.addEventListener("click", () => switchView("review"));
  document.getElementById("quickGoQbankBtn")?.addEventListener("click", () => switchView("qbank"));
  switchView(state.currentView, true);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
