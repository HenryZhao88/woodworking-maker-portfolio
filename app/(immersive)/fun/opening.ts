import { gsap } from "gsap";

export type Rect = { left: number; top: number; width: number; height: number };

// One curve for the whole move: it eases out of rest, picks up speed through the middle and
// settles gently into place, like a camera operator's hand rather than a UI tween.
const glide = "power3.inOut";

/** The box a `contain`ed image actually fills inside its frame. */
function containedBox(img: HTMLImageElement, aspect: number): Rect {
  const frame = img.getBoundingClientRect();
  const left = getComputedStyle(img).objectPosition.startsWith("0%");
  if (frame.width / frame.height > aspect) {
    const width = frame.height * aspect;
    return { left: left ? frame.left : frame.left + (frame.width - width) / 2, top: frame.top, width, height: frame.height };
  }
  const height = frame.width / aspect;
  return { left: frame.left, top: frame.top + (frame.height - height) / 2, width: frame.width, height };
}

export type Opening = {
  /** Where the notes' photo sits on screen, for the camera to land the flight's photo on. */
  rect: Rect | null;
  /** Reveal the notes around the photo once the camera has landed on it. */
  play(): void;
  /** Finish at once (the notes closed early). */
  finish(): void;
};

/**
 * Open the notes. From a button, the window glides in straight away. From a photo in the flight
 * (`landing`), the notes open invisible first, so the camera knows exactly where to bring the
 * photo; once it is there, `play` lays the page's copy of the photo over the 3D one at the same
 * size and spot, and the window, backdrop and words form around it.
 */
export function prepareOpening(
  dialog: HTMLDialogElement,
  landing: boolean,
  src: string | null,
  aspect: number,
): Opening {
  const quiet = { rect: null, play() {}, finish() {} };
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return quiet;
  const target = dialog.querySelector<HTMLImageElement>("[data-stage-photo]");
  const holding = landing && !!src && !!target;
  // The words, and the photo itself too when it isn't arriving from the flight.
  const body = [
    ...dialog.querySelectorAll<HTMLElement>("[data-notes-reveal]"),
    ...(!holding && target ? [target.closest("figure")!.firstElementChild as HTMLElement] : []),
  ];
  const { backgroundColor, borderColor } = getComputedStyle(dialog);
  const timeline = gsap.timeline({ paused: true });
  let copy: HTMLImageElement | null = null;
  let rect: Rect | null = null;

  // The window's surface gathers in on its own, so anything inside it can stay fully opaque.
  timeline.fromTo(
    dialog,
    { backgroundColor: "rgba(13, 9, 11, 0)", borderColor: "rgba(255, 255, 255, 0)" },
    { backgroundColor, borderColor, duration: 0.8, ease: glide, clearProps: "backgroundColor,borderColor" },
    0,
  );

  if (holding && target && src) {
    // The photo arrives from the flight, so it skips its own little rise-in (which would also
    // throw off the measurement below by its 10px).
    target.style.animation = "none";
    rect = containedBox(target, aspect);
    // Held invisible, backdrop and all, while the camera flies in.
    dialog.dataset.holding = "";
    gsap.set(dialog, { backgroundColor: "rgba(13, 9, 11, 0)", borderColor: "rgba(255, 255, 255, 0)" });
    gsap.set([...body, target], { opacity: 0 });
    // The same file the flight drew the photo from, so it is already loaded and shows at once.
    copy = document.createElement("img");
    copy.src = src;
    copy.alt = "";
    Object.assign(copy.style, {
      position: "fixed",
      zIndex: "10",
      margin: "0",
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      objectFit: "cover",
      pointerEvents: "none",
      opacity: "0",
    });
    dialog.append(copy);
    // Over the 3D photo, to the pixel: a short crossfade hides the change of grading.
    timeline.to(copy, { opacity: 1, duration: 0.3, ease: "power1.out" }, 0);
    // Hand over to the page's own image once it has decoded.
    const swap = () => {
      gsap.set(target, { opacity: 1 });
      gsap.to(copy, { opacity: 0, duration: 0.25, onComplete: () => copy?.remove() });
    };
    timeline.call(() => {
      if (target.complete && target.naturalWidth) swap();
      else target.addEventListener("load", swap, { once: true });
    }, [], 0.9);
  } else {
    timeline.fromTo(
      dialog,
      { y: 34, scale: 0.975 },
      { y: 0, scale: 1, duration: 0.95, ease: glide, clearProps: "transform" },
      0,
    );
  }
  // The words arrive after the picture, one block after another.
  timeline.fromTo(
    body,
    { opacity: 0, y: 18 },
    { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.07, clearProps: "opacity,transform" },
    holding ? 0.25 : 0.3,
  );
  if (!holding) timeline.play();

  return {
    rect,
    play() {
      delete dialog.dataset.holding;
      timeline.play();
    },
    finish() {
      delete dialog.dataset.holding;
      timeline.progress(1).kill();
      copy?.remove();
      gsap.set([...body, ...(target ? [target] : [])], { clearProps: "opacity,transform" });
      gsap.set(dialog, { clearProps: "backgroundColor,borderColor,transform" });
    },
  };
}
