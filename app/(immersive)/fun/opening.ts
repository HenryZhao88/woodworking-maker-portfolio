import { gsap } from "gsap";

export type Rect = { left: number; top: number; width: number; height: number };

// One curve for the whole move: it eases out of rest, picks up speed through the middle and
// settles gently into place, like a camera operator's hand rather than a UI tween.
const glide = "power3.inOut";
const FLIGHT = 1.15;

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

/**
 * Open the notes. With `from` (a photo clicked in the flight), a copy of that photo lifts off
 * its place in the scene and flies into the notes' photo frame while the window gathers around
 * it; the text follows once it lands. Without it, the window itself glides in.
 * Returns a cleanup that finishes the animation at once.
 */
export function playOpening(dialog: HTMLDialogElement, from: Rect | null, src: string | null, aspect: number) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const target = dialog.querySelector<HTMLImageElement>("[data-stage-photo]");
  const flies = !!(from && src && target && from.width > 4 && from.height > 4);
  // The text, and the photo too when it isn't flying in on its own.
  const body = [
    ...dialog.querySelectorAll<HTMLElement>("[data-notes-reveal]"),
    ...(!flies && target ? [target.closest("figure")!.firstElementChild as HTMLElement] : []),
  ];
  const timeline = gsap.timeline();
  let copy: HTMLImageElement | null = null;

  // The window's surface gathers in on its own, so anything inside it can stay fully opaque.
  const { backgroundColor, borderColor } = getComputedStyle(dialog);
  timeline.fromTo(
    dialog,
    { backgroundColor: "rgba(13, 9, 11, 0)", borderColor: "rgba(255, 255, 255, 0)" },
    { backgroundColor, borderColor, duration: 0.8, ease: glide, clearProps: "backgroundColor,borderColor" },
    0,
  );

  if (flies && from && src && target) {
    const to = containedBox(target, aspect);
    copy = document.createElement("img");
    copy.src = src;
    copy.alt = "";
    // Inside the modal so it shares its top layer; fixed to the viewport, since the dialog itself
    // is never transformed on this path.
    Object.assign(copy.style, {
      position: "fixed",
      zIndex: "10",
      margin: "0",
      objectFit: "cover",
      pointerEvents: "none",
      boxShadow: "0 30px 90px #000a",
    });
    dialog.append(copy);
    gsap.set(target, { opacity: 0 });
    timeline
      .fromTo(
        copy,
        { left: from.left, top: from.top, width: from.width, height: from.height, rotation: -2.5, borderRadius: 2 },
        { left: to.left, top: to.top, width: to.width, height: to.height, rotation: 0, borderRadius: 0, duration: FLIGHT, ease: glide },
        0,
      )
      .set(target, { opacity: 1 })
      .to(copy, { opacity: 0, duration: 0.2, ease: "none" })
      .call(() => copy?.remove());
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
    from ? FLIGHT * 0.72 : 0.3,
  );

  return () => {
    timeline.progress(1).kill();
    copy?.remove();
    if (target) gsap.set(target, { clearProps: "opacity" });
    gsap.set(dialog, { clearProps: "backgroundColor,borderColor,transform" });
  };
}
