// Onboarding prototype config. Keep real values OUT of git.
// googleClientId: a Google OAuth Web client id (public, but still not committed here).
// Put your own in config.local.js (git-ignored), which overrides this file:
//   window.ONBOARDING_CONFIG = { googleClientId: "xxxx.apps.googleusercontent.com" };
// Empty client id = demo mode: the sign-in button simulates the login.
// Google Identity Services needs an http(s) origin (python -m http.server), not file://.
window.ONBOARDING_CONFIG = window.ONBOARDING_CONFIG || { googleClientId: "" };
