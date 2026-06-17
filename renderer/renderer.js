// DOM refs
var webview = document.getElementById("reader");
var btnOnTop = document.getElementById("btn-ontop");
var btnHide = document.getElementById("btn-hide");
var btnSettings = document.getElementById("btn-settings");
var btnExit = document.getElementById("btn-exit");
var btnCloseSettings = document.getElementById("btn-close-settings");
var settingsOverlay = document.getElementById("settings-overlay");
var settingsPanel = document.getElementById("settings-panel");
var winOpacitySlider = document.getElementById("win-opacity");
var settingsOpacitySlider = document.getElementById("settings-opacity");
var winOpacityVal = document.getElementById("win-opacity-val");
var settingsOpacityVal = document.getElementById("settings-opacity-val");
var toggleMouseHide = document.getElementById("toggle-mousehide");
var profileList = document.getElementById("profile-list");
var currentProfileName = document.getElementById("current-profile-name");
var newProfileInput = document.getElementById("new-profile-input");
var btnSaveProfile = document.getElementById("btn-save-profile");


// State
var alwaysOnTop = true, mouseHideEnabled = true;
var windowOpacity = 0.85, textOpacity = 1, settingsOpacity = 0.94;
var isOnReadingPage = false, transparencyInjected = false, urlCheckTimer = null;
var currentProfile = "默认", profiles = {};

// ====== Init ======
async function init() {
  var s = await window.moyuAPI.getSettings();
  alwaysOnTop = s.alwaysOnTop !== false;
  mouseHideEnabled = s.mouseHideEnabled !== false;
  windowOpacity = s.windowOpacity || 0.85;
  settingsOpacity = s.settingsOpacity != null ? s.settingsOpacity : 0.94;
  currentProfile = s.currentProfile || "默认";
  profiles = s.profiles || {};

  if (!profiles["默认"]) profiles["默认"] = { windowOpacity: 0.85, textOpacity: 1, settingsOpacity: 0.94, windowBounds: null };

  winOpacitySlider.value = windowOpacity;
  settingsOpacitySlider.value = settingsOpacity;
  updateAllLabels();
  updateOnTopBtn();
  toggleMouseHide.checked = mouseHideEnabled;
  applySettingsOpacity();
  renderProfileList();
  currentProfileName.textContent = currentProfile;

  webview.addEventListener("did-navigate", checkReadingPage);
  webview.addEventListener("did-navigate-in-page", checkReadingPage);
  webview.addEventListener("did-stop-loading", function() {
    setTimeout(checkReadingPage, 600);
    setTimeout(checkReadingPage, 2000);
  });
  urlCheckTimer = setInterval(checkReadingPage, 3000);
}

// ====== Reading Page Detection ======
function checkReadingPage() {
  try {
    var url = webview.getURL();
    var isReading = /weread\.qq\.com\/web\/reader\//.test(url);
    if (isReading && !isOnReadingPage) { isOnReadingPage = true; injectCSS(); }
    else if (!isReading && isOnReadingPage) { isOnReadingPage = false; removeCSS(); }
  } catch(_) {}
}

// ====== CSS Injection ======
function injectCSS() {
  if (transparencyInjected) return;
  var script = "window.__moyuToggleTransparency&&window.__moyuToggleTransparency(true)";
  webview.executeJavaScript(script).then(function(){transparencyInjected=true;}).catch(function(){});
  if (textOpacity < 1) {
    webview.executeJavaScript("window.__moyuSetTextOpacity&&window.__moyuSetTextOpacity(" + textOpacity + ")").catch(function(){});
  }
}

function removeCSS() {
  webview.executeJavaScript("window.__moyuToggleTransparency&&window.__moyuToggleTransparency(false)")
    .then(function(){transparencyInjected=false;}).catch(function(){});
  webview.executeJavaScript(
    "var s=document.getElementById('__moyu_text_opacity__');if(s)s.remove();"
  ).catch(function(){});
}

// ====== Sliders ======
winOpacitySlider.addEventListener("input", function() {
  windowOpacity = parseFloat(winOpacitySlider.value);
  window.moyuAPI.setSetting("windowOpacity", windowOpacity);
  winOpacityVal.textContent = Math.round(windowOpacity * 100) + "%";
});

});

settingsOpacitySlider.addEventListener("input", function() {
  settingsOpacity = parseFloat(settingsOpacitySlider.value);
  settingsOpacityVal.textContent = Math.round(settingsOpacity * 100) + "%";
  applySettingsOpacity();
});

settingsOpacitySlider.addEventListener("change", function() {
  window.moyuAPI.setSetting("settingsOpacity", settingsOpacity);
});

function applySettingsOpacity() {
  if (settingsPanel) settingsPanel.style.background = "rgba(30,32,40," + settingsOpacity + ")";
  var hdr = document.querySelector(".settings-header");
  if (hdr) hdr.style.background = "rgba(30,32,40," + settingsOpacity + ")";
}

function updateAllLabels() {
  winOpacityVal.textContent = Math.round(windowOpacity * 100) + "%";
  settingsOpacityVal.textContent = Math.round(settingsOpacity * 100) + "%";
}

// ====== Top Bar ======
btnOnTop.addEventListener("click", function() {
  alwaysOnTop = !alwaysOnTop;
  window.moyuAPI.setSetting("alwaysOnTop", alwaysOnTop);
  updateOnTopBtn();
});
function updateOnTopBtn() { btnOnTop.classList.toggle("active", alwaysOnTop); }

btnHide.addEventListener("click", function() { window.moyuAPI.setSetting("_hideWindow", true); });
btnExit.addEventListener("click", function() { window.moyuAPI.setSetting("_quit", true); });

// ====== Settings Panel ======
btnSettings.addEventListener("click", function() { settingsOverlay.classList.remove("hidden"); });
btnCloseSettings.addEventListener("click", function() { settingsOverlay.classList.add("hidden"); });
settingsOverlay.addEventListener("click", function(e) {
  if (e.target === settingsOverlay) settingsOverlay.classList.add("hidden");
});

toggleMouseHide.addEventListener("change", function() {
  mouseHideEnabled = toggleMouseHide.checked;
  window.moyuAPI.setSetting("mouseHideEnabled", mouseHideEnabled);
});

document.addEventListener("keydown", function(e) {
  if (e.key === "Escape") settingsOverlay.classList.add("hidden");
});

// ====== Profile Management ======
function renderProfileList() {
  profileList.innerHTML = "";
  var names = Object.keys(profiles);
  names.forEach(function(name) {
    var item = document.createElement("div");
    item.className = "profile-item" + (name === currentProfile ? " active" : "");
    item.innerHTML = '<span class="profile-item-name">' + name + '</span>';
    if (name !== "默认") {
      var delBtn = document.createElement("button");
      delBtn.className = "profile-btn danger";
      delBtn.textContent = "删";
      delBtn.addEventListener("click", function(e) { e.stopPropagation(); deleteProfile(name); });
      item.appendChild(delBtn);
    }
    item.addEventListener("click", function() { switchProfile(name); });
    profileList.appendChild(item);
  });
}

function getCurrentConfig() {
  return {
    windowOpacity: windowOpacity,
    settingsOpacity: settingsOpacity,
    windowBounds: null  // saved separately
  };
}

btnSaveProfile.addEventListener("click", function() {
  var name = newProfileInput.value.trim();
  if (!name) return;
  if (name === "默认") { alert('"默认"为保留配置名，请换个名称'); return; }
  profiles[name] = getCurrentConfig();
  window.moyuAPI.setSetting("profiles", profiles);
  newProfileInput.value = "";
  renderProfileList();
});

function switchProfile(name) {
  var cfg = profiles[name];
  if (!cfg) return;
  currentProfile = name;
  windowOpacity = cfg.windowOpacity || 0.85;
  settingsOpacity = cfg.settingsOpacity != null ? cfg.settingsOpacity : 0.94;

  winOpacitySlider.value = windowOpacity;
  textOpacitySlider.value = textOpacity;
  settingsOpacitySlider.value = settingsOpacity;
  updateAllLabels();
  applySettingsOpacity();

  window.moyuAPI.setSetting("currentProfile", name);
  window.moyuAPI.setSetting("windowOpacity", windowOpacity);
  window.moyuAPI.setSetting("textOpacity", textOpacity);
  window.moyuAPI.setSetting("settingsOpacity", settingsOpacity);

  currentProfileName.textContent = name;
  if (isOnReadingPage) { removeCSS(); injectCSS(); }
  renderProfileList();
}

function deleteProfile(name) {
  if (name === "默认") return;
  if (name === currentProfile) {
    switchProfile("默认");
  }
  delete profiles[name];
  window.moyuAPI.setSetting("profiles", profiles);
  renderProfileList();
}

init();
