// Project pages: scene tabs, section highlighting, play-on-view figures, reveal on scroll.
(function () {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canObserve = "IntersectionObserver" in window;

  // Scene tabs: any [data-scene-tabs] container whose children carry data-scene="Label".
  // Without JS every scene stays visible, stacked.
  document.querySelectorAll("[data-scene-tabs]").forEach((container, groupIndex) => {
    const panels = Array.from(container.querySelectorAll(":scope > [data-scene]"));
    if (panels.length < 2) return;

    const tablist = document.createElement("div");
    tablist.className = "proj-tabs";
    tablist.setAttribute("role", "tablist");
    if (container.getAttribute("aria-label")) tablist.setAttribute("aria-label", container.getAttribute("aria-label"));

    let lastGroup = null;
    const buttons = panels.map((panel, i) => {
      const id = `scene-${groupIndex}-${i}`;
      // Optional data-group="Dataset" adds a small heading before that dataset's scenes.
      if (panel.dataset.group && panel.dataset.group !== lastGroup) {
        lastGroup = panel.dataset.group;
        const label = document.createElement("span");
        label.className = "proj-tab-group";
        label.setAttribute("aria-hidden", "true");
        label.textContent = lastGroup;
        tablist.appendChild(label);
      }
      panel.id = panel.id || `${id}-panel`;
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", `${id}-tab`);

      const button = document.createElement("button");
      button.type = "button";
      button.id = `${id}-tab`;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-controls", panel.id);
      button.textContent = panel.dataset.scene;
      button.addEventListener("click", () => select(i, true));
      button.addEventListener("keydown", (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const next = (i + step + panels.length) % panels.length;
        select(next, true);
        buttons[next].focus();
      });
      tablist.appendChild(button);
      return button;
    });

    function select(index, userAction) {
      panels.forEach((panel, i) => {
        const active = i === index;
        panel.hidden = !active;
        buttons[i].setAttribute("aria-selected", String(active));
        buttons[i].tabIndex = active ? 0 : -1;
        panel.querySelectorAll("video").forEach((video) => {
          if (!active) video.pause();
          else if (userAction && !reduceMotion) video.play().catch(() => {});
        });
      });
    }

    container.classList.add("is-tabbed");
    container.parentNode.insertBefore(tablist, container);
    select(0, false);
  });

  // Emitter ablation: one set of buttons switches the variant shown in every scene.
  // Each data-variant-<key>="Label|avg count" attribute on the viewer becomes a button.
  document.querySelectorAll("[data-ablation-viewer]").forEach((viewer) => {
    const variants = Object.keys(viewer.dataset)
      .filter((key) => key.startsWith("variant") && key !== "variant")
      .map((key) => {
        const slug = key.slice("variant".length).replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()).replace(/^-/, "");
        const [label, count] = viewer.dataset[key].split("|");
        return { slug, label, count };
      });
    const bar = document.createElement("div");
    bar.className = "proj-tabs";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Emitter representation");
    const buttons = variants.map((variant) => {
      const button = document.createElement("button");
      button.type = "button";
      button.innerHTML = `${variant.label}<small>${variant.count}</small>`;
      button.title = `${variant.count} emitters per scene on average`;
      button.addEventListener("click", () => show(variant));
      bar.appendChild(button);
      return { button, variant };
    });
    function show(variant) {
      viewer.dataset.active = variant.slug;
      viewer.querySelectorAll("[data-variant-label]").forEach((el) => (el.textContent = variant.label));
      buttons.forEach(({ button, variant: v }) => button.setAttribute("aria-pressed", String(v === variant)));
    }
    viewer.parentNode.insertBefore(bar, viewer);
    show(variants.find((v) => v.slug === viewer.dataset.active) || variants[variants.length - 1]);
  });

  if (!canObserve) {
    document.querySelectorAll(".reveal").forEach((el) => el.classList.add("is-visible"));
    return;
  }

  // Fade sections in as they enter the viewport.
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { rootMargin: "0px 0px -8% 0px" }
  );
  document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

  // Highlight the section-nav link for the section currently in view.
  const navLinks = Array.from(document.querySelectorAll(".proj-section-nav a"));
  const sections = navLinks.map((link) => document.querySelector(link.getAttribute("href"))).filter(Boolean);
  const visible = new Map();
  // At the very bottom the last section may never reach the detection band, so it wins there.
  const atBottom = () =>
    window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  const update = () => {
    const current = atBottom() ? sections[sections.length - 1] : sections.find((section) => visible.get(section.id));
    navLinks.forEach((link) => {
      const active = current && link.getAttribute("href") === `#${current.id}`;
      link.classList.toggle("is-active", Boolean(active));
      if (active) {
        link.setAttribute("aria-current", "true");
        // On narrow screens the bar scrolls sideways: keep the active link in view.
        const bar = link.parentElement;
        const left = link.offsetLeft - (bar.clientWidth - link.offsetWidth) / 2;
        // Instant: a smooth scroll here gets cancelled when the page itself is smooth-scrolling.
        bar.scrollLeft = Math.max(0, left);
      } else link.removeAttribute("aria-current");
    });
  };
  const sectionObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => visible.set(entry.target.id, entry.isIntersecting));
      update();
    },
    { rootMargin: "-30% 0px -60% 0px" }
  );
  sections.forEach((section) => sectionObserver.observe(section));
  let wasAtBottom = false;
  window.addEventListener(
    "scroll",
    () => {
      const bottom = atBottom();
      if (bottom !== wasAtBottom && sections.length) {
        wasAtBottom = bottom;
        update();
      }
    },
    { passive: true }
  );

  // Animated figures play once when scrolled into view, then offer a replay button.
  document.querySelectorAll("video[data-play-on-view]").forEach((video) => {
    const figure = video.closest("figure");
    const replay = document.createElement("button");
    replay.type = "button";
    replay.className = "proj-replay";
    replay.innerHTML = '<i class="fas fa-redo" aria-hidden="true"></i> Replay';
    replay.addEventListener("click", () => {
      video.currentTime = 0;
      video.play().catch(() => {});
      replay.classList.remove("is-visible");
    });
    figure.appendChild(replay);
    video.addEventListener("ended", () => replay.classList.add("is-visible"));

    if (reduceMotion) {
      replay.classList.add("is-visible");
      replay.innerHTML = '<i class="fas fa-play" aria-hidden="true"></i> Play animation';
      return;
    }
    let played = false;
    new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !played) {
            played = true;
            video.play().catch(() => replay.classList.add("is-visible"));
          }
        });
      },
      { threshold: 0.6 }
    ).observe(video);
  });

  // Pause looping videos while they are off screen to save battery.
  // Result clips also start by themselves the first time they come into view.
  document.querySelectorAll("video[autoplay], .proj-result video").forEach((video) => {
    const isResult = Boolean(video.closest(".proj-result"));
    video.addEventListener("play", () => (video.dataset.started = "1"));
    new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting && !video.paused) {
            video.dataset.autoPaused = "1";
            video.pause();
          } else if (entry.isIntersecting && !reduceMotion && !video.closest("[hidden]")) {
            if (video.dataset.autoPaused || (isResult && !video.dataset.started)) {
              delete video.dataset.autoPaused;
              video.play().catch(() => {});
            }
          }
        });
      },
      { threshold: 0.25 }
    ).observe(video);
  });

  // Sound toggle for a muted autoplay video: [data-sound-for="<video id>"]. Stays in sync with the native controls.
  document.querySelectorAll("[data-sound-for]").forEach((button) => {
    const video = document.getElementById(button.dataset.soundFor);
    if (!video) return;
    const icon = button.querySelector("i");
    const label = button.querySelector("span");
    const sync = () => {
      const on = !video.muted && video.volume > 0;
      button.classList.toggle("is-on", on);
      button.setAttribute("aria-pressed", String(on));
      if (icon) icon.className = on ? "fas fa-volume-up" : "fas fa-volume-mute";
      if (label) label.textContent = on ? "Sound on" : "Turn on sound";
    };
    button.addEventListener("click", () => {
      video.muted = !video.muted;
      if (!video.muted && video.volume === 0) video.volume = 1;
      video.play().catch(() => {});
      sync();
    });
    video.addEventListener("volumechange", sync);
    sync();
  });

  // Video chapters: buttons with data-seek="seconds" inside [data-chapters-for="<video id>"].
  // Clicking jumps the video to that chapter; the current chapter stays highlighted while it plays.
  document.querySelectorAll("[data-chapters-for]").forEach((list) => {
    const video = document.getElementById(list.dataset.chaptersFor);
    if (!video) return;
    const buttons = Array.from(list.querySelectorAll("button[data-seek]"));
    const starts = buttons.map((button) => parseFloat(button.dataset.seek));
    buttons.forEach((button, i) => {
      button.addEventListener("click", () => {
        video.currentTime = starts[i];
        video.play().catch(() => {});
      });
    });
    const mark = () => {
      let current = -1;
      starts.forEach((start, i) => {
        if (video.currentTime >= start - 0.25) current = i;
      });
      buttons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === current)));
    };
    video.addEventListener("timeupdate", mark);
    video.addEventListener("seeked", mark);
    mark();
  });
})();
