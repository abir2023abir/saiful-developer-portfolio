"use client";

import { getImageProps } from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type RefObject } from "react";
import {
  cardAt,
  createRingLayer,
  type RingCard,
  type RingView,
} from "@/lib/orbit-ring";

export type OrbitItem = { slug: string; title: string; image: string };

const CARDS = 12;
/** Radians a second: one turn in about forty seconds. */
const CRUISE = 0.16;

/**
 * Project cards circling the portrait. The ring turns on its own, speeds up with
 * the scroll, can be dragged sideways, and slows under the pointer so a card can
 * be clicked. Everything runs off one frame loop with no React renders in it.
 */
export default function OrbitRing({
  items,
  portrait,
  ready,
  paused,
}: {
  items: OrbitItem[];
  /** The ring is centred on this element and sized from it. */
  portrait: RefObject<HTMLElement | null>;
  ready: boolean;
  paused: boolean;
}) {
  const router = useRouter();
  const farCanvas = useRef<HTMLCanvasElement>(null);
  const nearCanvas = useRef<HTMLCanvasElement>(null);
  const caption = useRef<HTMLSpanElement>(null);
  const state = useRef({ ready, paused });

  useEffect(() => {
    state.current = { ready, paused };
  }, [ready, paused]);

  useEffect(() => {
    const far = farCanvas.current;
    const near = nearCanvas.current;
    if (!far || !near || items.length === 0) return;

    // A short list goes round more than once rather than leaving a gap.
    const ring = Array.from(
      { length: CARDS },
      (_, i) => items[i % items.length],
    );
    const cards: RingCard[] = ring.map(() => ({
      theta: 0,
      scale: 1,
      opacity: 0,
    }));
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let layers = [createRingLayer(far, "far"), createRingLayer(near, "near")];

    const compact = window.innerWidth < 640;
    const loaded: (HTMLImageElement | undefined)[] = [];
    let alive = true;
    ring.forEach((item, index) => {
      // Through the image optimiser: small files, and same-origin even when the
      // upload lives on the blob store, which WebGL would otherwise refuse.
      const { props } = getImageProps({
        src: item.image,
        alt: "",
        width: compact ? 192 : 320,
        height: compact ? 120 : 200,
      });
      const image = new Image();
      image.src = props.src;
      image.decode().then(
        () => {
          if (!alive) return;
          loaded[index] = image;
          layers.forEach((layer) => layer?.setImage(index, image));
        },
        // A missing screenshot leaves its place empty; the ring goes on.
        () => {},
      );
    });

    const view: RingView = {
      cx: 0,
      cy: 0,
      width: 0,
      height: 0,
      radius: 1,
      arc: ((Math.PI * 2) / CARDS) * 0.86,
      cardHeight: 0,
      pitch: 0.24,
      roll: -0.2,
      opacity: 0,
    };
    let radius = 0;
    const measure = () => {
      const box = portrait.current;
      if (!box) return;
      view.width = near.clientWidth;
      view.height = near.clientHeight;
      view.cx = box.offsetLeft + box.offsetWidth * 0.5;
      // Level with the chin, so the near side passes below the face.
      view.cy = box.offsetTop + box.offsetHeight * 0.84;
      radius = box.offsetWidth * 0.8;
    };
    const resize = new ResizeObserver(measure);
    resize.observe(near);
    if (portrait.current) resize.observe(portrait.current);
    measure();

    let spin = 0;
    let push = 0;
    let open = 0;
    let slow = 1;
    let hovered = -1;
    let pointer: { x: number; y: number } | null = null;
    let lean = { x: 0, y: 0 };
    let drag: { id: number; x: number; time: number; moved: number } | null =
      null;
    let scroll = window.scrollY;
    let last = 0;
    let frame = 0;
    let visible = true;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const moved = window.scrollY - scroll;
      scroll = window.scrollY;

      const { ready: started, paused: held } = state.current;
      if (started) open = Math.min(1, open + dt / (calm ? 0.6 : 1.8));
      const settled = 1 - Math.pow(1 - open, 4);

      if (!calm && !held) push += moved * 0.0022;
      push *= Math.exp(-dt * 2.4);
      const target = held ? 0 : hovered >= 0 ? 0.2 : 1;
      slow += (target - slow) * (1 - Math.exp(-dt * 6));
      const cruise = calm ? CRUISE * 0.45 : CRUISE;
      if (!drag)
        spin -= (cruise * slow + push + (calm ? 0 : (1 - settled) * 2.6)) * dt;

      lean.x += ((pointer?.x ?? 0) - lean.x) * (1 - Math.exp(-dt * 4));
      lean.y += ((pointer?.y ?? 0) - lean.y) * (1 - Math.exp(-dt * 4));
      view.pitch = 0.24 + lean.y * 0.1;
      view.roll = -0.2 + lean.x * 0.05;
      view.opacity = settled;
      view.radius = radius * (0.6 + 0.4 * settled);
      view.cardHeight = (view.radius * view.arc) / 1.6;

      cards.forEach((card, i) => {
        card.theta = spin + (i / CARDS) * Math.PI * 2;
        const ease = 1 - Math.exp(-dt * 9);
        card.scale += ((i === hovered ? 1.1 : 1) - card.scale) * ease;
        if (loaded[i]) card.opacity += (1 - card.opacity) * ease * 0.6;
      });
      layers.forEach((layer) => layer?.draw(view, cards));
    };

    const start = () => {
      cancelAnimationFrame(frame);
      last = performance.now();
      scroll = window.scrollY;
      if (visible) frame = requestAnimationFrame(tick);
    };
    // Nothing is drawn while the hero is scrolled away.
    const watch = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      start();
    });
    watch.observe(near);

    const hover = (index: number) => {
      if (index === hovered) return;
      hovered = index;
      // The site cursor reads this and opens into its VIEW badge.
      if (index < 0) near.removeAttribute("data-cursor");
      else near.setAttribute("data-cursor", "view");
      if (caption.current)
        caption.current.textContent = index < 0 ? "" : ring[index].title;
    };
    const find = (e: PointerEvent) => {
      const box = near.getBoundingClientRect();
      return cardAt(view, cards, e.clientX - box.left, e.clientY - box.top);
    };
    const move = (e: PointerEvent) => {
      if (drag && drag.id === e.pointerId) {
        const dx = e.clientX - drag.x;
        const elapsed = Math.max((e.timeStamp - drag.time) / 1000, 0.004);
        const turn = dx / view.radius;
        spin += turn;
        // Kept for the release, so a flick carries on.
        push = -Math.max(-4, Math.min(4, turn / elapsed));
        drag = {
          id: drag.id,
          x: e.clientX,
          time: e.timeStamp,
          moved: drag.moved + Math.abs(dx),
        };
        return;
      }
      if (e.pointerType !== "mouse") return;
      pointer = {
        x: e.clientX / window.innerWidth - 0.5,
        y: e.clientY / window.innerHeight - 0.5,
      };
      hover(find(e));
    };
    const press = (e: PointerEvent) => {
      if (e.button !== 0 || find(e) < 0) return;
      near.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, time: e.timeStamp, moved: 0 };
      push = 0;
    };
    const release = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      const tapped = drag.moved < 6;
      // Held still before letting go is a stop, not a flick.
      if (e.timeStamp - drag.time > 80) push = 0;
      drag = null;
      const index = tapped ? find(e) : -1;
      if (index >= 0) router.push(`/work/${ring[index].slug}`);
    };
    const cancel = () => {
      drag = null;
    };
    const leave = () => {
      pointer = null;
      hover(-1);
    };
    near.addEventListener("pointermove", move);
    near.addEventListener("pointerdown", press);
    near.addEventListener("pointerup", release);
    near.addEventListener("pointercancel", cancel);
    near.addEventListener("pointerleave", leave);

    // Phones drop WebGL contexts when memory runs short. Build it back.
    const lost = (e: Event) => e.preventDefault();
    const restored = () => {
      layers = [createRingLayer(far, "far"), createRingLayer(near, "near")];
      loaded.forEach((image, index) => {
        if (image) layers.forEach((layer) => layer?.setImage(index, image));
      });
    };
    for (const canvas of [far, near]) {
      canvas.addEventListener("webglcontextlost", lost);
      canvas.addEventListener("webglcontextrestored", restored);
    }

    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
      near.removeEventListener("pointermove", move);
      near.removeEventListener("pointerdown", press);
      near.removeEventListener("pointerup", release);
      near.removeEventListener("pointercancel", cancel);
      near.removeEventListener("pointerleave", leave);
      for (const canvas of [far, near]) {
        canvas.removeEventListener("webglcontextlost", lost);
        canvas.removeEventListener("webglcontextrestored", restored);
      }
      layers.forEach((layer) => layer?.destroy());
    };
  }, [items, portrait, router]);

  return (
    <>
      <canvas
        ref={farCanvas}
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
      />
      {/* Sideways swipes turn the ring, vertical ones still scroll the page. */}
      <canvas
        ref={nearCanvas}
        aria-hidden
        className="absolute inset-0 z-20 h-full w-full touch-pan-y select-none"
      />
      <span
        ref={caption}
        aria-hidden
        className="eyebrow pointer-events-none absolute bottom-8 right-28 z-30 hidden text-white lg:block"
      />
    </>
  );
}
