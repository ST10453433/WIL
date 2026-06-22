// ===== data.js — Fetches products from Firestore =====
// Requires window.db to be set by the Firebase block in index.html (loaded first)

// These will be populated after Firestore fetch
let PURSES = [];
let WEAVES = [];
let ALL_PRODUCTS = [];

// ── Firestore imports (same CDN version as index.html) ──
import("https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js")
  .then(({ collection, getDocs }) => {

    async function loadProducts() {
      try {
        // Wait until window.db is ready (Firebase block in index.html runs first)
        if (!window.db) {
          await new Promise(resolve => {
            const interval = setInterval(() => {
              if (window.db) { clearInterval(interval); resolve(); }
            }, 50);
          });
        }

        const db = window.db;

        // Fetch both collections in parallel
        const [pursesSnap, weavesSnap] = await Promise.all([
          getDocs(collection(db, "purses")),
          getDocs(collection(db, "weaves"))
        ]);

        PURSES = pursesSnap.docs.map(doc => doc.data());
        WEAVES = weavesSnap.docs.map(doc => doc.data());
        ALL_PRODUCTS = [...PURSES, ...WEAVES];

        // Sort by id so order is consistent (p1, p2 … w1, w2 …)
        PURSES.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
        WEAVES.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
        ALL_PRODUCTS = [...PURSES, ...WEAVES];

        console.log(`✅ Loaded ${PURSES.length} purses and ${WEAVES.length} weaves from Firestore`);

        // Tell app.js the data is ready
        window.PURSES = PURSES;
        window.WEAVES = WEAVES;
        window.ALL_PRODUCTS = ALL_PRODUCTS;
        document.dispatchEvent(new Event("productsReady"));

      } catch (err) {
        console.error("❌ Firestore load failed:", err);
        // Show a user-friendly message on the page
        document.querySelectorAll('.products-grid').forEach(grid => {
          grid.innerHTML = `<p style="color:#b5536a;padding:2rem;text-align:center;">
            ⚠️ Could not load products. Please check your internet connection and try again.
          </p>`;
        });
      }
    }

    loadProducts();
  });