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
var textOpacitySlider = document.getElementById("text-opacity");
var settingsOpacitySlider = document.getElementById("settings-opacity");
var winOpacityVal = document.getElementById("win-opacity-val");
var textOpacityVal = document.getElementById("text-opacity-val");
var settingsOpacityVal = document.getElementById("settings-opacity-val");
var toggleMouseHide = document.getElementById("toggle-mousehide");
var profileList = document.getElementById("profile-list");
var currentProfileName = document.getElementById("current-profile-name");
var newProfileInput = document.getElementById("new-profile-input");
var btnSaveProfile = document.getElementById("btn-save-profile");

var TRANSPARENT_CSS = "html,body,#app{background:transparent!important;background-color:transparent!important;}#app>div,[class*='readerContainer'],[class*='reader-container'],.reader-main,.readerContent,div[class*='reader_main'],div[class*='reader-content'],div[class*='layout'],div[class*='wrapper']{background-color:transparent!important;background:transparent!important;}header,nav,.topBar,div[class*='topBar'],div[class*='top-bar'],div[class*='header'],div[class*='navbar'],div[class*='menu'],div[class*='toolbar']{background-color:transparent!important;background:transparent!important;}[class*='card'],[class*='Card'],[class*='panel'],[class*='Panel']{background-color:transparent!important;box-shadow:none!important;border-color:transparent!important;}img,video,canvas,svg,iframe,.cover,[class*='cover'],[class*='avatar'],[class*='poster'],[class*='thumbnail'],[class*='banner'],[class*='image'],[class*='icon']{opacity:0!important;visibility:hidden!important;}::-webkit-scrollbar{width:0!important;height:0!important;display:none!important;}::-webkit-scrollbar-track,::-webkit-scrollbar-thumb{display:none!important;}.reader-catalog,div[class*='catalog'],div[class*='Catalog'],div[class*='toc'],.readerControls,div[class*='readerControls'],div[class*='reader-controls'],div[class*='sidebar'],div[class*='Sidebar'],div[class*='drawer'],div[class*='Drawer'],div[class*='progress'],div[class*='Progress']{opacity:0!important;visibility:hidden!important;}[style*='background-color:rgb(255,255,255)'],[style*='background-color:#fff'],[style*='background-color:#FFF'],[style*='background:rgb(255,255,255)'],[style*='background:#fff'],[style*='background:#FFF']{background-color:transparent!important;background:transparent!important;}.reader-bottom-bar,div[class*='bottomBar'],div[class*='bottom-bar'],div[class*='footerBar']{opacity:0!important;}";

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
  textOpacity = s.textOpacity != null ? s.textOpacity : 1;
  settingsOpacity = s.settingsOpacity != null ? s.settingsOpacity : 0.94;
  currentProfile = s.currentProfile || "默认";
  profiles = s.profiles || {};

  if (!profiles["默认"]) profiles["默认"] = { windowOpacity: 0.85, textOpacity: 1, settingsOpacity: 0.94, windowBounds: null };

  winOpacitySlider.value = windowOpacity;
  textOpacitySlider.value = textOpacity;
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
  // Build CSS with current textOpacity
  var css = TRANSPARENT_CSS;
  if (textOpacity < 1) {
    css += "p,span,h1,h2,h3,h4,div{opacity:" + textOpacity + "!important;}";
  }
  var script = "(function(){if(document.getElementById('moyu-t'))return;" +
    "var s=document.createElement('style');s.id='moyu-t';" +
    "s.textContent=" + JSON.stringify(css) + ";" +
    "document.head.appendChild(s);})();";
  webview.executeJavaScript(script).then(function(){transparencyInjected=true;}).catch(function(){});
}

function removeCSS() {
  webview.executeJavaScript(
    "(function(){var s=document.getElementById('moyu-t');if(s)s.remove();})();"
  ).then(function(){transparencyInjected=false;}).catch(function(){});
}

// ====== Sliders ======
winOpacitySlider.addEventListener("input", function() {
  windowOpacity = parseFloat(winOpacitySlider.value);
  window.moyuAPI.setSetting("windowOpacity", windowOpacity);
  winOpacityVal.textContent = Math.round(windowOpacity * 100) + "%";
});

textOpacitySlider.addEventListener("input", function() {
  textOpacity = parseFloat(textOpacitySlider.value);
  textOpacityVal.textContent = Math.round(textOpacity * 100) + "%";
});

textOpacitySlider.addEventListener("change", function() {
  window.moyuAPI.setSetting("textOpacity", textOpacity);
  if (isOnReadingPage) { removeCSS(); injectCSS(); }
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
  textOpacityVal.textContent = Math.round(textOpacity * 100) + "%";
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
    textOpacity: textOpacity,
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
  textOpacity = cfg.textOpacity != null ? cfg.textOpacity : 1;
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
