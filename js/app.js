/* ==========================================================================
   THE SYNCHRONY WING — AUTO-TRACE INTERACTIVE ENGINE (js/app.js)
   Automatically traces images/1.jpg ... images/500.jpg in your images folder,
   updates the live counter in real time, and merges matching stories from data.js.
   ========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
    const state = {
        activePillar: PILLARS_DATA[0].id,
        selectedPAA: "ALL",
        selectedSDG: "ALL",
        searchQuery: "",
        visibleCount: SITE_CONFIG.batchSize,
        allExhibits: [],
        filteredItems: [],
        activeModalIndex: -1,
        isScanning: true
    };

    // DOM References
    const liveCountEl = document.getElementById("liveCount");
    const targetCountEl = document.getElementById("targetCount");
    const progressFillEl = document.getElementById("progressFill");
    const progressTrackEl = document.getElementById("progressTrack");

    const circlesNavEl = document.getElementById("circlesNav");
    const pillarIndexEl = document.getElementById("pillarIndex");
    const pillarTaglineEl = document.getElementById("pillarTagline");
    const pillarHeadingEl = document.getElementById("pillarHeading");
    const pillarBodyEl = document.getElementById("pillarBody");
    const pillarHighlightsEl = document.getElementById("pillarHighlights");

    const paaOverviewEl = document.getElementById("paaOverviewList");
    const sdgOverviewEl = document.getElementById("sdgOverviewList");

    const searchInputEl = document.getElementById("searchInput");
    const paaFilterEl = document.getElementById("paaFilterButtons");
    const sdgFilterEl = document.getElementById("sdgFilterButtons");
    const resultsStatusEl = document.getElementById("resultsStatus");
    const resetFiltersBtn = document.getElementById("resetFiltersBtn");
    const galleryGridEl = document.getElementById("galleryGrid");
    const loadMoreBtn = document.getElementById("loadMoreBtn");

    // Modal DOM
    const modalEl = document.getElementById("exhibitModal");
    const modalCloseBtn = document.getElementById("modalClose");
    const modalImageEl = document.getElementById("modalImage");
    const modalArchiveNoEl = document.getElementById("modalArchiveNo");
    const modalBadgesEl = document.getElementById("modalBadges");
    const modalTitleEl = document.getElementById("modalTitle");
    const modalSubtitleEl = document.getElementById("modalSubtitle");
    const modalStoryEl = document.getElementById("modalStory");
    const modalGreenSkillEl = document.getElementById("modalGreenSkill");
    const modalPaaListEl = document.getElementById("modalPaaList");
    const modalSdgListEl = document.getElementById("modalSdgList");
    const modalPrevBtn = document.getElementById("modalPrev");
    const modalNextBtn = document.getElementById("modalNext");

    const padArchiveNo = (num) => String(num).padStart(3, "0");
    const folder = SITE_CONFIG.imageFolder || "images";
    const ext = SITE_CONFIG.imageExtension || ".jpg";
    const getImagePath = (item) => item.image || `${folder}/${item.id}${ext}`;

    // Index any stories already entered in js/data.js by their numeric ID
    const storyMap = new Map();
    if (Array.isArray(ARCHIVE_DATA)) {
        ARCHIVE_DATA.forEach((entry) => {
            if (entry && typeof entry.id !== "undefined") {
                storyMap.set(Number(entry.id), entry);
            }
        });
    }

    // Build an exhibit record: uses data.js story if present, else creates a clean auto-traced frame
    function buildExhibitRecord(id) {
        const saved = storyMap.get(id);
        const imgPath = `${folder}/${id}${ext}`;
        if (saved) {
            return {
                id,
                image: saved.image || imgPath,
                alt: saved.alt || saved.title || `In situ farmland moment #${padArchiveNo(id)}`,
                title: saved.title || `Unrepeatable Moment #${padArchiveNo(id)}`,
                subtitle: saved.subtitle || "",
                story: saved.story || "In situ farmland moment captured where nature and time intersect.",
                paa: Array.isArray(saved.paa) && saved.paa.length ? saved.paa : ["PAA2"],
                sdg: Array.isArray(saved.sdg) && saved.sdg.length ? saved.sdg : ["SDG4", "SDG15"],
                greenSkill: saved.greenSkill || "Ecological Observation — Pause and examine the adaptive geometry behind this fleeting natural form.",
                hasStory: true
            };
        }

        return {
            id,
            image: imgPath,
            alt: `In situ farmland capture — Archive No. ${padArchiveNo(id)}`,
            title: `Unrepeatable Moment #${padArchiveNo(id)}`,
            subtitle: "In Situ Farmland Capture · Story Ready for data.js",
            story: `Captured in situ on our farmland as ${id}${ext}. Add an entry with id: ${id} inside js/data.js to attach its curated story, UNESCO Priority Action Areas, and UN SDGs.`,
            paa: ["PAA2"],
            sdg: ["SDG4", "SDG15"],
            greenSkill: "Active Field Sight — Observe this natural form closely and ask what structural, ecological, or climate-resilient lesson it demonstrates.",
            hasStory: false
        };
    }

    /* ----------------------------------------------------------------------
       1. LIVE COUNTER UPDATE (Updates in Real Time as Images Are Traced)
       ---------------------------------------------------------------------- */
    function updateLiveCounter(count) {
        const capacity = SITE_CONFIG.archiveCapacity || 500;
        targetCountEl.textContent = capacity;
        liveCountEl.textContent = padArchiveNo(count);

        const percent = Math.min((count / capacity) * 100, 100);
        progressTrackEl.setAttribute("aria-valuenow", count);
        progressFillEl.style.width = `${percent}%`;
    }

    /* ----------------------------------------------------------------------
       2. AUTO-TRACE ENGINE (Probes images/1.jpg ... images/500.jpg)
       Works both locally via file:// and on live web servers.
       ---------------------------------------------------------------------- */
    function probeImageExists(src) {
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
                const ok = img.naturalWidth > 0;
                img.onload = img.onerror = null;
                img.src = ""; // Release decoded bitmap memory immediately
                resolve(ok);
            };
            img.onerror = () => {
                img.onload = img.onerror = null;
                resolve(false);
            };
            img.src = src;
        });
    }

    async function traceImagesFolder() {
        const maxCapacity = SITE_CONFIG.archiveCapacity || 500;
        const stopLimit = SITE_CONFIG.stopAfterConsecutiveMissing || 25;
        const chunkSize = 15; // Concurrent probes per step for smooth, lightweight tracing

        state.isScanning = true;
        state.allExhibits = [];
        updateLiveCounter(0);
        resultsStatusEl.textContent = `Tracing ${folder}/1${ext} ... ${maxCapacity}${ext}...`;

        let consecutiveMisses = 0;
        let foundIds = new Set();

        for (let start = 1; start <= maxCapacity; start += chunkSize) {
            const batchIds = [];
            for (let id = start; id < start + chunkSize && id <= maxCapacity; id++) {
                batchIds.push(id);
            }

            const results = await Promise.all(
                batchIds.map(async (id) => {
                    const exists = await probeImageExists(`${folder}/${id}${ext}`);
                    return { id, exists };
                })
            );

            let newFoundInBatch = false;
            for (const res of results) {
                if (res.exists) {
                    consecutiveMisses = 0;
                    foundIds.add(res.id);
                    state.allExhibits.push(buildExhibitRecord(res.id));
                    newFoundInBatch = true;
                } else {
                    consecutiveMisses++;
                }
            }

            if (newFoundInBatch) {
                state.allExhibits.sort((a, b) => a.id - b.id);
                updateLiveCounter(state.allExhibits.length);
                renderFrameworkDecks();
                applyFilters();
            }

            if (consecutiveMisses >= stopLimit) {
                break;
            }
        }

        // Also include any explicit data.js entries whose IDs might sit beyond a gap
        storyMap.forEach((entry, id) => {
            if (!foundIds.has(id)) {
                state.allExhibits.push(buildExhibitRecord(id));
            }
        });

        state.allExhibits.sort((a, b) => a.id - b.id);
        state.isScanning = false;
        updateLiveCounter(state.allExhibits.length);
        renderFrameworkDecks();
        applyFilters();
    }

    /* ----------------------------------------------------------------------
       3. FIVE CIRCLES INFOGRAPH CONTROLLER
       ---------------------------------------------------------------------- */
    function renderCircles() {
        const centerIndex = Math.floor(PILLARS_DATA.length / 2);

        circlesNavEl.innerHTML = PILLARS_DATA.map((pillar, idx) => {
            const distance = Math.abs(idx - centerIndex);
            const tierClass =
                distance === 0
                    ? "circle-node--center"
                    : distance === 1
                    ? "circle-node--mid"
                    : "circle-node--outer";

            return `
            <button
                type="button"
                class="circle-node ${tierClass} ${pillar.id === state.activePillar ? "active" : ""}"
                data-pillar="${pillar.id}"
                role="tab"
                aria-selected="${pillar.id === state.activePillar}"
            >
                <span class="circle-num">RING ${pillar.ringNo}</span>
                <span class="circle-title">${pillar.shortTitle}</span>
                <span class="circle-sub">${pillar.circleSub}</span>
            </button>
        `;
        }).join("");

        circlesNavEl.querySelectorAll(".circle-node").forEach((btn) => {
            btn.addEventListener("click", () => {
                state.activePillar = btn.dataset.pillar;
                updatePillarView();
            });
        });

        updatePillarView();
    }

    function updatePillarView() {
        const pillar = PILLARS_DATA.find((p) => p.id === state.activePillar) || PILLARS_DATA[0];

        circlesNavEl.querySelectorAll(".circle-node").forEach((btn) => {
            const isActive = btn.dataset.pillar === pillar.id;
            btn.classList.toggle("active", isActive);
            btn.setAttribute("aria-selected", isActive);
        });

        pillarIndexEl.textContent = `RING ${pillar.ringNo} / 0${PILLARS_DATA.length}`;
        pillarTaglineEl.textContent = pillar.tagline;
        pillarHeadingEl.textContent = pillar.heading;
        pillarBodyEl.textContent = pillar.body;
        pillarHighlightsEl.innerHTML = pillar.highlights
            .map((item) => `<div class="highlight-pill">${item}</div>`)
            .join("");
    }

    /* ----------------------------------------------------------------------
       4. UNESCO PAA & UN SDG OVERVIEW DECKS (Click to Jump & Filter)
       ---------------------------------------------------------------------- */
    function renderFrameworkDecks() {
        paaOverviewEl.innerHTML = Object.entries(UNESCO_PAA).map(([key, item]) => {
            const count = state.allExhibits.filter((ex) => ex.paa.includes(key)).length;
            return `
                <button type="button" class="framework-item-btn" data-jump-paa="${key}">
                    <div class="framework-item-top">
                        <span class="framework-name">${item.title}</span>
                        <span class="framework-code">${item.code} · ${count}</span>
                    </div>
                    <p class="framework-desc">${item.desc}</p>
                </button>
            `;
        }).join("");

        sdgOverviewEl.innerHTML = Object.entries(UN_SDGS).map(([key, item]) => {
            const count = state.allExhibits.filter((ex) => ex.sdg.includes(key)).length;
            return `
                <button type="button" class="framework-item-btn" data-jump-sdg="${key}">
                    <div class="framework-item-top">
                        <span class="framework-name">${item.title}</span>
                        <span class="framework-code">${item.code} · ${count}</span>
                    </div>
                    <p class="framework-desc">${item.desc}</p>
                </button>
            `;
        }).join("");

        paaOverviewEl.querySelectorAll("[data-jump-paa]").forEach((btn) => {
            btn.addEventListener("click", () => {
                state.selectedPAA = btn.dataset.jumpPaa;
                state.selectedSDG = "ALL";
                state.visibleCount = SITE_CONFIG.batchSize;
                applyFilters();
                document.getElementById("archive").scrollIntoView({ behavior: "smooth" });
            });
        });

        sdgOverviewEl.querySelectorAll("[data-jump-sdg]").forEach((btn) => {
            btn.addEventListener("click", () => {
                state.selectedSDG = btn.dataset.jumpSdg;
                state.selectedPAA = "ALL";
                state.visibleCount = SITE_CONFIG.batchSize;
                applyFilters();
                document.getElementById("archive").scrollIntoView({ behavior: "smooth" });
            });
        });
    }

    /* ----------------------------------------------------------------------
       5. ARCHIVE FILTERS, SEARCH & 500-SCALE BATCH RENDERING
       ---------------------------------------------------------------------- */
    function renderFilterPills() {
        const paaButtons = [`<button type="button" class="filter-pill ${state.selectedPAA === "ALL" ? "active" : ""}" data-paa="ALL">All PAAs</button>`]
            .concat(Object.entries(UNESCO_PAA).map(([key, val]) =>
                `<button type="button" class="filter-pill ${state.selectedPAA === key ? "active" : ""}" data-paa="${key}" title="${val.title}">${val.code}</button>`
            ));
        paaFilterEl.innerHTML = paaButtons.join("");

        const sdgButtons = [`<button type="button" class="filter-pill ${state.selectedSDG === "ALL" ? "active" : ""}" data-sdg="ALL">All SDGs</button>`]
            .concat(Object.entries(UN_SDGS).map(([key, val]) =>
                `<button type="button" class="filter-pill ${state.selectedSDG === key ? "active" : ""}" data-sdg="${key}" title="${val.title}">${val.code}</button>`
            ));
        sdgFilterEl.innerHTML = sdgButtons.join("");

        paaFilterEl.querySelectorAll("[data-paa]").forEach((btn) => {
            btn.addEventListener("click", () => {
                state.selectedPAA = btn.dataset.paa;
                state.visibleCount = SITE_CONFIG.batchSize;
                applyFilters();
            });
        });

        sdgFilterEl.querySelectorAll("[data-sdg]").forEach((btn) => {
            btn.addEventListener("click", () => {
                state.selectedSDG = btn.dataset.sdg;
                state.visibleCount = SITE_CONFIG.batchSize;
                applyFilters();
            });
        });
    }

    function applyFilters() {
        const q = state.searchQuery.trim().toLowerCase();

        state.filteredItems = state.allExhibits.filter((item) => {
            const matchesPAA = state.selectedPAA === "ALL" || item.paa.includes(state.selectedPAA);
            const matchesSDG = state.selectedSDG === "ALL" || item.sdg.includes(state.selectedSDG);
            const matchesQuery = !q ||
                String(item.id).includes(q) ||
                padArchiveNo(item.id).includes(q) ||
                item.title.toLowerCase().includes(q) ||
                (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
                item.story.toLowerCase().includes(q) ||
                (item.greenSkill && item.greenSkill.toLowerCase().includes(q));
            return matchesPAA && matchesSDG && matchesQuery;
        });

        renderFilterPills();
        renderGallery();
    }

    function renderGallery() {
        const totalMatches = state.filteredItems.length;
        const slice = state.filteredItems.slice(0, state.visibleCount);

        const isFiltered = state.selectedPAA !== "ALL" || state.selectedSDG !== "ALL" || state.searchQuery.trim() !== "";
        resetFiltersBtn.classList.toggle("hidden", !isFiltered);

        const scanNote = state.isScanning ? " · Tracing folder..." : "";
        resultsStatusEl.textContent = `Showing ${slice.length} of ${totalMatches} matching moments (${state.allExhibits.length} / ${SITE_CONFIG.archiveCapacity} traced in ${folder}/)${scanNote}`;

        if (totalMatches === 0) {
            galleryGridEl.innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 60px 20px; color: var(--text-muted);">
                    ${state.isScanning
                        ? `Scanning ${folder}/ folder for numbered images (1${ext} – ${SITE_CONFIG.archiveCapacity}${ext})...`
                        : `No archived moments match that filter. Confirm your photos are named 1${ext}, 2${ext}, ... inside the ${folder}/ folder.`}
                </div>
            `;
            loadMoreBtn.classList.add("hidden");
            return;
        }

        galleryGridEl.innerHTML = slice.map((item, idx) => {
            const imgSrc = getImagePath(item);
            const paaTags = item.paa.map((k) => `<span class="tag-paa">${UNESCO_PAA[k]?.code || k}</span>`).join("");
            const sdgTags = item.sdg.map((k) => `<span class="tag-sdg">${UN_SDGS[k]?.code || k}</span>`).join("");

            return `
                <article class="exhibit-card" data-modal-index="${idx}" tabindex="0" role="button" aria-label="Open Archive No. ${padArchiveNo(item.id)}: ${item.title}">
                    <div class="exhibit-media">
                        <img
                            src="${imgSrc}"
                            alt="${item.alt || item.title}"
                            loading="lazy"
                            decoding="async"
                        >
                        <span class="archive-badge">ARCHIVE NO. ${padArchiveNo(item.id)}</span>
                    </div>
                    <div class="exhibit-body">
                        <div class="card-tags">${paaTags}${sdgTags}</div>
                        <h3 class="exhibit-title">${item.title}</h3>
                        ${item.subtitle ? `<p class="exhibit-subtitle">${item.subtitle}</p>` : ""}
                        <p class="exhibit-excerpt">${item.story}</p>
                        <div class="exhibit-footer">
                            <span>${item.hasStory ? "Inspect Story &amp; Green Skill" : `Photo ${item.id}${ext} · Open Frame`}</span>
                            <span>&rarr;</span>
                        </div>
                    </div>
                </article>
            `;
        }).join("");

        galleryGridEl.querySelectorAll(".exhibit-card").forEach((card) => {
            const open = () => openModal(Number(card.dataset.modalIndex));
            card.addEventListener("click", open);
            card.addEventListener("keydown", (e) => {
                if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    open();
                }
            });
        });

        const remaining = totalMatches - slice.length;
        if (remaining > 0) {
            loadMoreBtn.textContent = `Load More Moments (${remaining} Remaining)`;
            loadMoreBtn.classList.remove("hidden");
        } else {
            loadMoreBtn.classList.add("hidden");
        }
    }

    /* ----------------------------------------------------------------------
       6. MUSEUM LIGHTBOX MODAL
       ---------------------------------------------------------------------- */
    function openModal(index) {
        if (index < 0 || index >= state.filteredItems.length) return;
        state.activeModalIndex = index;
        const item = state.filteredItems[index];
        const imgSrc = getImagePath(item);

        modalImageEl.src = imgSrc;
        modalImageEl.alt = item.alt || item.title;
        modalArchiveNoEl.textContent = `ARCHIVE NO. ${padArchiveNo(item.id)} / ${SITE_CONFIG.archiveCapacity}`;

        modalBadgesEl.innerHTML = [
            ...item.paa.map((k) => `<span class="tag-paa">${UNESCO_PAA[k]?.code || k}</span>`),
            ...item.sdg.map((k) => `<span class="tag-sdg">${UN_SDGS[k]?.code || k}</span>`)
        ].join("");

        modalTitleEl.textContent = item.title;
        modalSubtitleEl.textContent = item.subtitle || "";
        modalStoryEl.textContent = item.story;
        modalGreenSkillEl.textContent = item.greenSkill || "Observe this natural form closely and identify one design or conservation principle applicable in daily life.";

        modalPaaListEl.innerHTML = item.paa.map((k) =>
            `<li><strong>${UNESCO_PAA[k]?.code || k}:</strong> ${UNESCO_PAA[k]?.title || ""}</li>`
        ).join("");

        modalSdgListEl.innerHTML = item.sdg.map((k) =>
            `<li><strong>${UN_SDGS[k]?.code || k}:</strong> ${UN_SDGS[k]?.title || ""}</li>`
        ).join("");

        modalEl.classList.remove("hidden");
        document.body.style.overflow = "hidden";
    }

    function closeModal() {
        modalEl.classList.add("hidden");
        document.body.style.overflow = "";
    }

    modalCloseBtn.addEventListener("click", closeModal);
    modalEl.addEventListener("click", (e) => {
        if (e.target === modalEl) closeModal();
    });

    modalPrevBtn.addEventListener("click", () => {
        const prev = (state.activeModalIndex - 1 + state.filteredItems.length) % state.filteredItems.length;
        openModal(prev);
    });

    modalNextBtn.addEventListener("click", () => {
        const next = (state.activeModalIndex + 1) % state.filteredItems.length;
        openModal(next);
    });

    document.addEventListener("keydown", (e) => {
        if (modalEl.classList.contains("hidden")) return;
        if (e.key === "Escape") closeModal();
        if (e.key === "ArrowLeft") modalPrevBtn.click();
        if (e.key === "ArrowRight") modalNextBtn.click();
    });

    searchInputEl.addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        state.visibleCount = SITE_CONFIG.batchSize;
        applyFilters();
    });

    resetFiltersBtn.addEventListener("click", () => {
        state.selectedPAA = "ALL";
        state.selectedSDG = "ALL";
        state.searchQuery = "";
        searchInputEl.value = "";
        state.visibleCount = SITE_CONFIG.batchSize;
        applyFilters();
    });

    loadMoreBtn.addEventListener("click", () => {
        state.visibleCount += SITE_CONFIG.batchSize;
        renderGallery();
    });


/* ----------------------------------------------------------------------
       7. BACK TO TOP TAB (Fades in after scrolling past the hero banner)
       ---------------------------------------------------------------------- */
    const backToTopBtn = document.getElementById("backToTop");
    if (backToTopBtn) {
        const toggleBackToTop = () => {
            backToTopBtn.classList.toggle("visible", window.scrollY > 420);
        };

        window.addEventListener("scroll", toggleBackToTop, { passive: true });
        toggleBackToTop();

        backToTopBtn.addEventListener("click", () => {
            window.scrollTo({ top: 0, behavior: "smooth" });
        });
    }


/* ----------------------------------------------------------------------
       8. DYNAMIC IMAGEOBJECT JSON-LD (Exposes All 208–500 Titles & Alt Texts)
       ---------------------------------------------------------------------- */
    function injectImageGallerySchema() {
        if (!Array.isArray(ARCHIVE_DATA) || ARCHIVE_DATA.length === 0) return;
        const base = window.location.href.split("#")[0].replace(/\/index\.html$/i, "/");
        const cleanBase = base.endsWith("/") ? base : `${base}/`;

        const schema = {
            "@context": "https://schema.org",
            "@type": "ImageGallery",
            "name": "The Synchrony Wing — Unrepeatable Moments Archive",
            "url": `${cleanBase}#archive`,
            "associatedMedia": ARCHIVE_DATA.map((item) => ({
                "@type": "ImageObject",
                "contentUrl": `${cleanBase}${getImagePath(item)}`,
                "name": item.subtitle ? `${item.title} — ${item.subtitle}` : item.title,
                "description": item.alt || item.story,
                "caption": item.alt || item.title
            }))
        };

        const script = document.createElement("script");
        script.type = "application/ld+json";
        script.textContent = JSON.stringify(schema);
        document.head.appendChild(script);
    }
    injectImageGallerySchema();


    // Boot Observatory & Auto-Trace images/ folder
    renderCircles();
    renderFrameworkDecks();
    traceImagesFolder();
});
