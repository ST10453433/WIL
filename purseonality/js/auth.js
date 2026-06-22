// ===== js/auth.js =====
// Handles all login, register, logout and auth state for the website.
// Requires window.db and window.auth to be set by the Firebase block in index.html.

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js";

import {
  doc,
  setDoc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js";

// ── Current logged-in user (null if guest) ──
window.currentUser = null;

// ── Watch for auth state changes (runs on every page load automatically) ──
// Firebase remembers the logged-in user between sessions — no need to log in every time.
onAuthStateChanged(window.auth, async (firebaseUser) => {
  if (firebaseUser) {
    // User is signed in — load their profile from Firestore
    try {
      const userDoc = await getDoc(doc(window.db, "users", firebaseUser.uid));
      if (userDoc.exists()) {
        window.currentUser = { id: firebaseUser.uid, ...userDoc.data() };
      } else {
        window.currentUser = {
          id: firebaseUser.uid,
          name: firebaseUser.email.split('@')[0],
          email: firebaseUser.email,
          role: 'customer'
        };
      }
    } catch (e) {
      window.currentUser = {
        id: firebaseUser.uid,
        name: firebaseUser.email.split('@')[0],
        email: firebaseUser.email,
        role: 'customer'
      };
    }
    onUserLoggedIn(window.currentUser);
  } else {
    // No user signed in
    window.currentUser = null;
    onUserLoggedOut();
  }
});

// ── Called automatically when a user is logged in (including on page refresh) ──
function onUserLoggedIn(user) {
  updateNavForLoggedInUser(user);
  showAppDownloadBanner();

  // If this user is the admin, show the Admin Dashboard button in the navbar
  if (user.role === 'admin') {
    showAdminButton();
  }

  // Merge any items added as guest into their Firestore account
  if (typeof mergeGuestDataToFirestore === 'function') {
    mergeGuestDataToFirestore(user.id);
  }

  // Load their saved cart and wishlist from Firestore
  if (typeof loadUserDataFromFirestore === 'function') {
    loadUserDataFromFirestore(user.id);
  }
}

// ── Called when user logs out ──
function onUserLoggedOut() {
  updateNavForGuest();
  hideAppDownloadBanner();
  removeAdminButton();
}

// ── Show Admin Dashboard button in the navbar (admin only) ──
function showAdminButton() {
  // Don't add it twice
  if (document.getElementById('admin-nav-btn')) return;

  const navRight = document.querySelector('.nav-right');
  if (!navRight) return;

  const btn = document.createElement('a');
  btn.id = 'admin-nav-btn';
  btn.href = 'admin.html';
  btn.title = 'Admin Dashboard';
  btn.innerHTML = `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <circle cx="12" cy="12" r="3"></circle>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
    </svg>
    Admin
  `;
  btn.style.cssText = `
    display: inline-flex; align-items: center; gap: 5px;
    background: #1A1018; color: white; border-radius: 50px;
    padding: .45rem 1rem; font-size: .85rem; font-weight: 600;
    text-decoration: none; transition: background .2s, transform .2s;
    white-space: nowrap;
  `;
  btn.onmouseover = () => { btn.style.background = '#E8176A'; btn.style.transform = 'translateY(-1px)'; };
  btn.onmouseout = () => { btn.style.background = '#1A1018'; btn.style.transform = 'translateY(0)'; };

  // Insert before the auth button so it appears to its left
  const authBtn = document.getElementById('auth-nav-btn');
  navRight.insertBefore(btn, authBtn);
}

// ── Remove Admin button when logging out ──
function removeAdminButton() {
  const btn = document.getElementById('admin-nav-btn');
  if (btn) btn.remove();
}

// ── Register a new customer ──
window.authRegister = async function() {
  const name = document.getElementById('auth-name')?.value?.trim();
  const email = document.getElementById('auth-email-reg')?.value?.trim();
  const password = document.getElementById('auth-password-reg')?.value;
  const confirm = document.getElementById('auth-confirm')?.value;

  if (!name || !email || !password) {
    showAuthError('Please fill in all fields.');
    return;
  }
  if (password.length < 6) {
    showAuthError('Password must be at least 6 characters.');
    return;
  }
  if (password !== confirm) {
    showAuthError('Passwords do not match.');
    return;
  }

  setAuthLoading(true);

  try {
    // 1. Create Firebase Auth account
    const cred = await createUserWithEmailAndPassword(window.auth, email, password);
    const uid = cred.user.uid;

    // 2. Save profile to Firestore
    await setDoc(doc(window.db, "users", uid), {
      name,
      email,
      role: 'customer',
      createdAt: serverTimestamp()
    });

    closeAuthModal();
    showToast(`Welcome to Purseonality, ${name}! 🎉`);
  } catch (err) {
    showAuthError(friendlyAuthError(err.code));
  } finally {
    setAuthLoading(false);
  }
};

// ── Log in an existing customer ──
window.authLogin = async function() {
  const email = document.getElementById('auth-email')?.value?.trim();
  const password = document.getElementById('auth-password')?.value;

  if (!email || !password) {
    showAuthError('Please enter your email and password.');
    return;
  }

  setAuthLoading(true);

  try {
    await signInWithEmailAndPassword(window.auth, email, password);
    closeAuthModal();
    showToast(`Welcome back! 👋`);
  } catch (err) {
    showAuthError(friendlyAuthError(err.code));
  } finally {
    setAuthLoading(false);
  }
};

// ── Log out ──
window.authLogout = async function() {
  await signOut(window.auth);
  window.cart = [];
  window.wishlist = [];
  localStorage.removeItem('purseonality-cart');
  localStorage.removeItem('purseonality-wishlist');
  if (typeof updateBadges === 'function') updateBadges();
  if (typeof refreshProductCards === 'function') refreshProductCards();
  showToast('You have been logged out.');
};

// ── Update navbar to show user's first name when logged in ──
function updateNavForLoggedInUser(user) {
  const btn = document.getElementById('auth-nav-btn');
  if (!btn) return;
  btn.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
      <circle cx="12" cy="7" r="4"></circle>
    </svg>
    <span class="auth-user-name">${user.name.split(' ')[0]}</span>
  `;
  btn.onclick = () => openAccountDropdown();
}

// ── Update navbar back to "Login" when logged out ──
function updateNavForGuest() {
  const btn = document.getElementById('auth-nav-btn');
  if (!btn) return;
  btn.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
      <circle cx="12" cy="7" r="4"></circle>
    </svg>
    Login
  `;
  btn.onclick = () => openAuthModal('login');
}

// ── Show/hide app download banner ──
function showAppDownloadBanner() {
  const banner = document.getElementById('app-download-banner');
  if (banner) banner.style.display = 'flex';
}
function hideAppDownloadBanner() {
  const banner = document.getElementById('app-download-banner');
  if (banner) banner.style.display = 'none';
}

// ── Open auth modal ──
window.openAuthModal = function(tab = 'login') {
  document.getElementById('auth-modal').classList.add('open');
  document.body.style.overflow = 'hidden';
  switchAuthTab(tab);
  clearAuthError();
};

window.closeAuthModal = function() {
  document.getElementById('auth-modal').classList.remove('open');
  document.body.style.overflow = '';
  clearAuthError();
};

window.switchAuthTab = function(tab) {
  const isLogin = tab === 'login';
  document.getElementById('auth-tab-login').classList.toggle('active', isLogin);
  document.getElementById('auth-tab-register').classList.toggle('active', !isLogin);
  document.getElementById('auth-form-login').style.display = isLogin ? 'block' : 'none';
  document.getElementById('auth-form-register').style.display = isLogin ? 'none' : 'block';
  clearAuthError();
};

// ── Account dropdown (shown when clicking name in navbar) ──
window.openAccountDropdown = function() {
  const existing = document.getElementById('account-dropdown');
  if (existing) { existing.remove(); return; }

  const user = window.currentUser;
  const dropdown = document.createElement('div');
  dropdown.id = 'account-dropdown';
  dropdown.className = 'account-dropdown';
  dropdown.innerHTML = `
    <div class="account-dropdown-header">
      <strong>${user?.name || 'My Account'}</strong>
      <span>${user?.email || ''}</span>
    </div>
    <div class="account-dropdown-divider"></div>
    ${user?.role === 'admin' ? `
    <a href="admin.html" class="account-dropdown-item" style="text-decoration:none;color:inherit">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"></rect><rect x="14" y="3" width="7" height="7"></rect><rect x="3" y="14" width="7" height="7"></rect><rect x="14" y="14" width="7" height="7"></rect></svg>
      Admin Dashboard
    </a>
    <div class="account-dropdown-divider"></div>
    ` : ''}
    <button onclick="closeAccountDropdown();showPage('home')" class="account-dropdown-item">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path></svg>
      Home
    </button>
    <button onclick="closeAccountDropdown();showPage('wishlist')" class="account-dropdown-item">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
      My Wishlist
    </button>
    <button onclick="closeAccountDropdown();showPage('cart')" class="account-dropdown-item">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line></svg>
      My Cart
    </button>
    <div class="account-dropdown-divider"></div>
    <button onclick="closeAccountDropdown();authLogout()" class="account-dropdown-item logout">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
      Log Out
    </button>
  `;

  document.querySelector('.nav-right').appendChild(dropdown);

  setTimeout(() => {
    document.addEventListener('click', closeAccountDropdownOutside);
  }, 0);
};

window.closeAccountDropdown = function() {
  const d = document.getElementById('account-dropdown');
  if (d) d.remove();
  document.removeEventListener('click', closeAccountDropdownOutside);
};

function closeAccountDropdownOutside(e) {
  const dropdown = document.getElementById('account-dropdown');
  const btn = document.getElementById('auth-nav-btn');
  if (dropdown && !dropdown.contains(e.target) && btn && !btn.contains(e.target)) {
    closeAccountDropdown();
  }
}

// ── Error handling helpers ──
function showAuthError(msg) {
  const el = document.getElementById('auth-error');
  if (el) { el.textContent = msg; el.style.display = 'block'; }
}
function clearAuthError() {
  const el = document.getElementById('auth-error');
  if (el) { el.textContent = ''; el.style.display = 'none'; }
}
function setAuthLoading(loading) {
  const loginBtn = document.getElementById('auth-login-btn');
  const registerBtn = document.getElementById('auth-register-btn');
  if (loginBtn) { loginBtn.disabled = loading; loginBtn.textContent = loading ? 'Please wait...' : 'Log In'; }
  if (registerBtn) { registerBtn.disabled = loading; registerBtn.textContent = loading ? 'Please wait...' : 'Create Account'; }
}
function friendlyAuthError(code) {
  const map = {
    'auth/user-not-found': 'No account found with this email.',
    'auth/wrong-password': 'Incorrect password. Please try again.',
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/email-already-in-use': 'An account with this email already exists.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/invalid-email': 'Please enter a valid email address.',
    'auth/too-many-requests': 'Too many attempts. Please try again later.',
    'auth/network-request-failed': 'No internet connection.',
  };
  return map[code] || 'Something went wrong. Please try again.';
}