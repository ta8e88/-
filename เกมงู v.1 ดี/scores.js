"use strict";

const ScoreManager = (function () {
  const STORAGE_KEY = "retro_snake_leaderboard_v1";
  const MAX_ENTRIES = 15;

  let currentScore = 0;

  function loadList() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveList(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (_) {
      // เพิกเฉยหากเบราว์เซอร์บล็อก localStorage
    }
  }

  function addScore(name, score) {
    const cleanName =
      String(name || "ผู้เล่นนิรนาม").trim().slice(0, 20) || "ผู้เล่นนิรนาม";
    const list = loadList();
    list.push({
      name: cleanName,
      score: Number(score) || 0,
      date: new Date().toLocaleDateString("th-TH")
    });
    list.sort((a, b) => b.score - a.score);
    const trimmed = list.slice(0, MAX_ENTRIES);
    saveList(trimmed);
    return trimmed;
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function renderLeaderboard(container) {
    if (!container) return;
    const list = loadList();
    if (list.length === 0) {
      container.innerHTML = '<p class="lb-empty">ยังไม่มีสกอร์ในเครื่อง</p>';
      return;
    }

    container.innerHTML = list
      .map(
        (item, idx) => `
        <div class="lb-row">
          <span class="lb-rank">#${idx + 1}</span>
          <span class="lb-name">${escapeHtml(item.name)}</span>
          <span class="lb-score">${item.score}</span>
        </div>`
      )
      .join("");
  }

  function refreshAllLeaderboards() {
    renderLeaderboard(document.getElementById("leaderboard-list"));
    renderLeaderboard(document.getElementById("modal-leaderboard-list"));
  }

  function handleSave() {
    const saveBox = document.getElementById("save-score-box");
    const nameInput = document.getElementById("player-name");
    const statusEl = document.getElementById("save-status");

    const name = nameInput ? nameInput.value : "";
    addScore(name, currentScore);

    if (saveBox) saveBox.classList.add("hidden");
    if (statusEl) statusEl.textContent = "บันทึกสกอร์ลงเครื่องแล้ว!";
    refreshAllLeaderboards();
  }

  function handleCancel() {
    const saveBox = document.getElementById("save-score-box");
    const statusEl = document.getElementById("save-status");

    if (saveBox) saveBox.classList.add("hidden");
    if (statusEl) statusEl.textContent = "ไม่ได้บันทึกสกอร์";
  }

  function openLeaderboardModal() {
    const modal = document.getElementById("leaderboard-modal");
    if (!modal) return;
    refreshAllLeaderboards();
    modal.classList.remove("hidden");
  }

  function closeLeaderboardModal() {
    const modal = document.getElementById("leaderboard-modal");
    if (modal) modal.classList.add("hidden");
  }

  function bindUI() {
    const btnSave = document.getElementById("btn-save-score");
    const btnCancel = document.getElementById("btn-cancel-score");
    const btnOpenLb = document.getElementById("btn-open-lb");
    const btnCloseLb = document.getElementById("btn-close-lb");
    const modal = document.getElementById("leaderboard-modal");

    if (btnSave) {
      btnSave.onclick = handleSave;
    }
    if (btnCancel) {
      btnCancel.onclick = handleCancel;
    }
    if (btnOpenLb) {
      btnOpenLb.onclick = openLeaderboardModal;
    }
    if (btnCloseLb) {
      btnCloseLb.onclick = closeLeaderboardModal;
    }
    if (modal) {
      modal.onclick = (e) => {
        if (e.target === modal) closeLeaderboardModal();
      };
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      bindUI();
      refreshAllLeaderboards();
    });
  } else {
    bindUI();
    refreshAllLeaderboards();
  }

  function openPrompt(score) {
    currentScore = Number(score) || 0;
    bindUI();
    const saveBox = document.getElementById("save-score-box");
    const nameInput = document.getElementById("player-name");
    const statusEl = document.getElementById("save-status");

    if (saveBox) saveBox.classList.remove("hidden");
    if (nameInput) {
      nameInput.value = "";
      nameInput.disabled = false;
    }
    if (statusEl) statusEl.textContent = "";
    refreshAllLeaderboards();
  }

  return {
    openPrompt,
    openLeaderboardModal,
    closeLeaderboardModal,
    addScore,
    loadList,
    renderLeaderboard
  };
})();
