// Positions on the same scroll track as the camera and the chapter links.
export const chapters = [
  { id: "workbench", label: "Workbench", at: 0 },
  { id: "drawing", label: "The drawing", at: 4 },
  { id: "process", label: "The build", at: 8 },
  { id: "finish", label: "The finish", at: 15 },
  { id: "projects", label: "Projects", at: 22 },
];
export const duration = chapters[chapters.length - 1].at;
export const photoStops = [8, 9.35, 10.7, 12.05, 13.4];
export type TourFrame = (position: number, elapsed: number) => void;
