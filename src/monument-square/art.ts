import { capacity, resources, names, type World, side, kind, mapWidth, mapHeight, type Action, type Building, type Item } from "./model";
import { avenue, stations, loadingBay, outerStops, tile, landing, type Point } from "./routes";

export function icon(m: Item | "auto") {
  return (
    '<svg viewBox="0 0 32 32" aria-hidden="true">' +
    (m === "auto" ? label(16, 23, "↻", "#24664a", 24) : cube(16, 21, 14, 7, 13, colors[m])) +
    "</svg>"
  );
}
const colors: Record<Item, string[]> = {
  wood: ["#f5cb91", "#996035", "#66371e"],
  P: ["#ffd69b", "#c88749", "#965b33"],
  T: ["#dbb380", "#a56636", "#69421e"],
  S: ["#ffdf95", "#edb565", "#c88946"],
  C: ["#ffe9aa", "#f4bd63", "#cd8843"],
  M: ["#ffb48c", "#d67750", "#ac5339"],
  G: ["#b4f1ed", "#75ccda", "#4397af"],
  B: ["#91a7ad", "#526c7c", "#2e4e63"],
  clay: ["#f5b08c", "#d47a58", "#a45341"],
  sand: ["#fff3c9", "#f4d18c", "#cf9b51"],
  ore: ["#a4a8ba", "#7a7e8d", "#575d6b"],
};
const poly = (points: Point[], fill: string, stroke = "none", width = 1) =>
  '<polygon points="' +
  points.map((p) => p.join(",")).join(" ") +
  '" fill="' +
  fill +
  '" stroke="' +
  stroke +
  '" stroke-linejoin="round" stroke-width="' +
  width +
  '"/>';
const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0) =>
  '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + r + '" fill="' + fill + '"/>';
const oval = (x: number, y: number, w: number, h: number, fill: string) =>
  '<ellipse cx="' + x + '" cy="' + y + '" rx="' + w + '" ry="' + h + '" fill="' + fill + '"/>';
const line = (x: number, y: number, X: number, Y: number, c: string, w = 2) =>
  '<path d="M' +
  x +
  " " +
  y +
  " L" +
  X +
  " " +
  Y +
  '" fill="none" stroke="' +
  c +
  '" stroke-width="' +
  w +
  '" stroke-linecap="round"/>';
const label = (x: number, y: number, t: string, c: string, s = 16) =>
  '<text text-anchor="middle" x="' +
  x +
  '" y="' +
  y +
  '" fill="' +
  c +
  '" font-size="' +
  s +
  '" font-weight="700">' +
  t.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") +
  "</text>";
const diamond = (x: number, y: number, w: number, h: number, c: string, edge?: string) =>
  poly(
    [
      [x - w, y],
      [x, y - h],
      [x + w, y],
      [x, y + h],
    ],
    c,
    edge,
  );
function cube(x: number, y: number, w: number, h: number, z: number, pal: string[], edge = "#35271333") {
  const [t, l, r] = pal;
  return (
    poly(
      [
        [x - w, y - z],
        [x, y + h - z],
        [x, y + h],
        [x - w, y],
      ],
      l,
      edge,
    ) +
    poly(
      [
        [x + w, y - z],
        [x, y + h - z],
        [x, y + h],
        [x + w, y],
      ],
      r,
      edge,
    ) +
    diamond(x, y - z, w, h, t, edge)
  );
}
let seed = 167;
function random() {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
}
function tree(x: number, y: number, s: number) {
  let a = oval(10, 0, 33, 12, "#325b4738") + cube(0, 0, 7, 4, 36, ["#915937", "#a26a43", "#6a4d34"]);
  const leaves = random() > 0.48 ? ["#95c957", "#66a44d", "#41834b"] : ["#7dbb60", "#419658", "#2d7754"];
  for (const [w, z, h] of [
    [30, 24, 24],
    [23, 47, 19],
    [15, 65, 13],
  ])
    a += cube(0, -z, w, w / 2, h, leaves, "#397c4422");
  return '<g transform="translate(' + x + " " + y + ") scale(" + s + ')">' + a + "</g>";
}
function sign(x: number, y: number, t: string) {
  const w = t.length * 10 + 26;
  return rect(x - w / 2, y - 23, w, 33, "#193f38e8", 13) + label(x, y, t, "#fffbea", 17);
}
// Keep the full-map view lightweight even on a narrow phone.
export function overview() {
  let a = rect(0, 0, mapWidth, mapHeight, "#bdda86");
  seed = 43;
  for (let i=0; i<175; i++) {
    const x = random()*mapWidth, y = random()*mapHeight;
    if (Math.abs(y-avenue) > 350) a += diamond(x,y,120,60,"#8cbf68");
  }
  a += rect(250, avenue-58, mapWidth-500,116,"#fff0bf",56);
  for (const [,x,y] of Object.values(stations)) {
    a += rect(x-48,Math.min(y,avenue),96,Math.abs(y-avenue),"#fff0bf");
  }
  for (const [k,palette] of [["wood",colors.P],["ore",colors.ore],["sand",colors.sand],["clay",colors.clay]] as const) {
    const [,x,y] = stations[k];
    a += cube(x,y,380,190,230,palette);
  }
  return a;
}

export function scene() {
  seed = 167;
  let grass = rect(0, 0, 320, 160, "#bdda86");
  for (let i = 0; i < 80; i++) {
    const x = random() * 320,
      y = random() * 160;
    grass += line(x, y, x - 3, y - 5, "#91bd60") + line(x, y, x + 2, y - 4, "#91bd60");
    if (i % 3 === 0) grass += oval(x - 3, y - 5, 3, 2, i % 2 ? "#fffbd9" : "#ffaf55");
  }
  let a = '<defs><pattern id="grass" width="320" height="160" patternUnits="userSpaceOnUse">' + grass + "</pattern>";
  a +=
    '<pattern id="pave" width="64" height="32" patternUnits="userSpaceOnUse">' +
    rect(0, 0, 64, 32, "#efdaad") +
    diamond(32, 16, 32, 16, "#f6e5bb", "#dbc89e") +
    "</pattern>";
  for (let i = 0; i < 5; i++) a += '<g id="tree' + i + '">' + tree(0, 0, 0.7 + random() * 0.8) + "</g>";
  a += '<pattern id="turf" width="64" height="32" patternUnits="userSpaceOnUse">' +
    diamond(32,16,32,16,"#c0df8b44","#a7ca75") + "</pattern></defs>";
  a += rect(0,0,mapWidth,mapHeight,"url(#grass)") + rect(0,0,mapWidth,mapHeight,"url(#turf)");
  const pine = (x: number, y: number) =>
    '<use href="#tree' + Math.floor(random() * 5) + '" x="' + x + '" y="' + y + '"/>';
  // Cluster trees beyond the avenue and leave the station paths clear.
  for (let n = 0; n < 360; n++) {
    const x = random() * mapWidth, y = random() * mapHeight;
    if (Math.abs(y - avenue) < 260 || Object.values(stations).some(
      ([, sx, sy]) => Math.abs(x-sx)<300 && y>Math.min(sy,avenue)-300 && y<Math.max(sy,avenue)+400)) continue;
    for (let i=0; i<6; i++) a += pine(x + random()*210, y + random()*140);
  }
  a += rect(250, avenue - 64, mapWidth - 500, 128, "url(#pave)", 52)
    + diamond(11520, avenue, 620, 310, "url(#pave)");
  for (let x=512; x<mapWidth; x+=512) {
    if (Math.abs(x - 11520) > 950) {
      for (const y of [avenue-85,avenue+95]) a += pine(x,y);
    }
  }
  for (const x of [11232,11808]) {
    a += cube(x, avenue, 42,21,16,colors.S) + cube(x,avenue-16,26,13,74,colors.C)
      + cube(x,avenue-90,35,17,14,colors.P);
  }
  for (const [, x, y] of new Set(Object.values(stations))) {
    a += rect(x - 43, Math.min(y, avenue), 86, Math.abs(avenue - y), "url(#pave)");
    a += diamond(x, y, 124, 62, "url(#pave)");
  }
  // Keep the illustrated landmarks local to their station coordinates.
  const at = (key: keyof typeof stations, x: number, y: number) =>
    '<g transform="translate(' + (stations[key][1]-x) + ' ' + (stations[key][2]-y) + ')">';
  a += at("clay",1580,395);
  // A stream, red terraced banks and a cart of wet clay.
  a += oval(1550, 265, 280, 113, "#da9a62") + oval(1550, 265, 242, 94, "#b76343") + oval(1550, 265, 207, 75, "#df8057");
  a += oval(1555, 270, 156, 56, "#5cb9b3") + oval(1550, 273, 130, 47, "#80d6c6");
  for (let i = 0; i < 20; i++) {
    const x = 1440 + random() * 195,
      y = 257 + random() * 32;
    a += line(x, y, x + 20, y, "#aff0d8", 3);
  }
  for (let i = 0; i < 18; i++)
    a += cube(1350 + i * 24, 323 + Math.sin((i / 18) * Math.PI) * 35, 23, 11, 12 + random() * 18, colors.clay);
  for (const x of [1380, 1410, 1695, 1727])
    for (let i = 0; i < 5; i++) a += line(x, 300, x - 11 + i * 5, 270 + random() * 22, "#548547", 4);
  a += sign(1560, 169, "Redbank clay pit");
  a += "</g>" + at("wood",440,500);
  // Forest clearings, stumps, cut logs and timber stacks.
  const logs = (x: number, y: number, n: number) => {
    let pile = "";
    for (let i = 0; i < n; i++) {
      const h = y - i * 14;
      pile += line(x, h, x + 62, h - 29, "#84472b", 17) + line(x, h - 3, x + 62, h - 32, "#bd7950", 6);
      pile += oval(x, h, 9, 10, "#f5cb91") + oval(x, h, 5, 6, "#a16a38") + oval(x, h, 3, 4, "#f5cb91");
    }
    return pile;
  };
  a += oval(456, 392, 210, 119, "#d7c480");
  for (let i = 0; i < 12; i++) a += pine(215 + i * 43, 295 + Math.abs(6 - i) * 18);
  for (const [x, y] of [
    [333, 426],
    [430, 385],
    [530, 411],
    [610, 462],
  ]) {
    a +=
      oval(x, y, 28, 12, "#805030") +
      rect(x - 22, y - 24, 44, 25, "#996035") +
      oval(x, y - 24, 22, 10, "#f2cd96") +
      oval(x, y - 24, 13, 6, "#bf8650") +
      oval(x, y - 24, 9, 4, "#f2cd96");
  }
  a +=
    line(433, 364, 458, 326, "#764223", 6) +
    rect(425, 355, 24, 12, "#4d6774", 3) +
    logs(469, 485, 3) +
    logs(270, 475, 2) +
    sign(440, 224, "Cedar grove");
  a += "</g>" + at("ore",2680,510);
  // Ore tunnel with a braced portal and mine rails.
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 7; i++) {
      const x = 2450 + i * 74 + j * 16,
        y = 306 + j * 48;
      a += cube(x, y, 72, 36, 55 + random() * 95, colors.ore);
    }
  a += rect(2602, 285, 151, 134, "#293441", 42) + rect(2617, 300, 120, 113, "#15222a", 35);
  for (const x of [2602, 2740]) a += rect(x, 287, 17, 134, "#87512e") + rect(x + 3, 292, 5, 125, "#de9d57");
  a += rect(2587, 277, 187, 20, "#b97743") + rect(2629, 310, 13, 26, "#ffb83c", 4);
  for (let i = 0; i < 7; i++) a += line(2628 - i * 6, 386 + i * 13, 2700 - i * 6, 386 + i * 13, "#845636", 8);
  for (const x of [2640, 2690]) a += line(x, 380, x - 45, 477, "#788793", 6);
  a += cube(2770, 471, 44, 22, 31, colors.B) + cube(2770, 438, 25, 12, 17, colors.ore) + sign(2670, 157, "Iron hollow");
  a += "</g>" + at("sand",2740,1510);
  // Dunes, tidal pools, foamy water and umbrellas of reed grass.
  a +=
    oval(2750, 1670, 450, 190, "#f6d797") +
    oval(2820, 1745, 404, 138, "#f7f6cf") +
    oval(2825, 1750, 399, 131, "#75d3d4") +
    oval(2870, 1780, 365, 110, "#44aaa9");
  for (let i = 0; i < 28; i++) {
    const x = 2530 + random() * 540,
      y = 1690 + random() * 78;
    a += line(x, y, x + 26, y, "#c1f3de", 3);
  }
  for (const [x, y] of [
    [2560, 1594],
    [2650, 1625],
    [2890, 1565],
    [2960, 1610],
  ]) {
    for (let i = 0; i < 4; i++) a += cube(x, y - 13 * i, 76 - i * 16, 38 - i * 8, 14, colors.sand, "#e6bb76");
  }
  a += sign(2740, 1600, "Sunwash sand bank");
  a += "</g>" + at("S",1240,1310);
  // Workshop strip and labeled storage.
  for (const [x, y, m] of [
    [1240, 1400, "M"],
    [2080, 1400, "B"],
  ] as const) {
    a +=
      cube(x, y, 62, 31, 10, colors.ore) +
      cube(x, y - 10, 52, 26, 54, colors[m]) +
      cube(x, y - 64, 37, 18, 14, colors[m]) +
      cube(x, y - 78, 18, 9, 40, colors.ore) +
      diamond(x, y - 118, 14, 7, "#482b21");
    a +=
      rect(x - 39, y - 36, 29, 34, "#592e28", 6) +
      rect(x - 35, y - 30, 20, 23, "#fc7e24", 4) +
      rect(x - 29, y - 22, 9, 14, "#ffe485", 3);
  }
  a +=
    cube(1410, 1390, 46, 23, 26, colors.P) +
    cube(1410, 1362, 21, 10, 18, colors.S) +
    line(1411, 1353, 1424, 1320, "#506478", 6) +
    line(1415, 1320, 1433, 1326, "#354658", 7);
  for (const [x, m] of [
    [1580, "S"],
    [1630, "G"],
    [1680, "B"],
    [1820, "M"],
    [1880, "M"],
  ] as const) {
    a += cube(x, 1390, 35, 17, 14, colors.P);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        a += cube(x + (i - j) * 11, 1374 + (i + j) * 5.5, 10, 5, m === "M" ? 9 : 20, colors[m]);
  }
  for (const key of ["S", "C", "M", "B", "depot"] as const) a += sign(stations[key][1]-9940, 1450, stations[key][0]);
  a += cube(760, 1540, 89, 44, 80, colors.P) + cube(760, 1455, 100, 50, 12, colors.M);
  a +=
    rect(701, 1494, 45, 68, "#503928") +
    logs(658, 1550, 2) +
    oval(780, 1533, 34, 34, "#d6e0e0") +
    oval(780, 1533, 26, 26, "#89a4a8");
  for (let i = 0; i < 12; i++) {
    const r = (i * Math.PI) / 6;
    a += line(
      780 + Math.cos(r) * 29,
      1533 + Math.sin(r) * 29,
      780 + Math.cos(r + 0.13) * 38,
      1533 + Math.sin(r + 0.13) * 38,
      "#d6e0e0",
      6,
    );
  }
  a += oval(780, 1533, 9, 9, "#354658") + logs(505, 1530, 5);
  for (let i = 0; i < 6; i++) a += cube(920, 1530 - i * 10, 50, 24, 9, colors.P);
  for (let i = 0; i < 12; i++)
    a += line(
      1031 + (i % 4) * 10,
      1530 - Math.floor(i / 4) * 9,
      1084 + (i % 4) * 10,
      1503 - Math.floor(i / 4) * 9,
      i % 2 ? "#905425" : "#d18b4d",
      6,
    );
  for (const k of ["woodBin", "P", "PBin", "TBin"] as const) a += sign(stations[k][1]-9940, 1610, stations[k][0]);
  return a + "</g>";
}
// Each carried unit follows its owner's transform, including on stairs.
export const units = {
  S: "square block",
  C: "chiseled block",
  B: "metal beam",
  G: "glass pane",
  M: "brick section",
  clay: "clay",
  ore: "ore",
  sand: "sand",
  wood: "log",
  P: "plank",
  T: "stick",
};
function cargo(m: Item | null) {
  if (!m) return "";
  const [top, left, right] = colors[m];
  let piece;
  switch (m) {
    case "wood":
      piece =
        line(-13, 6, 13, -6, right, 17) +
        line(-13, 4, 13, -8, left, 9) +
        oval(-13, 6, 8, 8, top) +
        oval(-13, 6, 4, 4, left);
      break;
    case "T":
      piece = line(-17, 8, 17, -8, "#543722", 9) + line(-17, 7, 17, -9, "#d4954d", 5) + oval(-17, 8, 3, 3, top);
      break;
    case "P":
    case "B":
      piece =
        poly(
          [
            [-22, 6],
            [9, -10],
            [22, -4],
            [22, 3],
            [-9, 19],
            [-22, 13],
          ],
          right,
          "#503921",
        ) +
        poly(
          [
            [-22, 6],
            [9, -10],
            [22, -4],
            [-9, 12],
          ],
          top,
          "#503921",
        ) +
        poly(
          [
            [-9, 12],
            [22, -4],
            [22, 3],
            [-9, 19],
          ],
          left,
          "#503921",
        );
      if (m === "B") piece += line(-8, 18, 22, 3, top, 3);
      break;
    case "G":
      piece =
        poly(
          [
            [-15, -8],
            [14, -15],
            [14, 9],
            [-15, 16],
          ],
          left,
          "#286582",
          3,
        ) +
        line(-9, 6, 1, -7, "white", 3) +
        line(0, 7, 10, -6, top, 3);
      break;
    case "sand":
    case "ore":
    case "clay":
      piece =
        poly(
          [
            [-17, 5],
            [-10, -9],
            [2, -14],
            [14, -7],
            [18, 8],
            [0, 15],
          ],
          left,
          right,
          2,
        ) +
        poly(
          [
            [-17, 5],
            [-10, -9],
            [2, -14],
            [14, -7],
            [-2, 1],
          ],
          top,
        ) +
        poly(
          [
            [-2, 1],
            [14, -7],
            [18, 8],
            [0, 15],
          ],
          right,
        );
      break;
    default:
      piece = cube(0, 9, 17, 8, 18, colors[m], "#7a4c26");
      if (m === "C") piece += line(-12, -2, -6, 1, "#935126", 3) + line(6, 1, 12, -2, "#935126", 3);
      if (m === "M") piece += line(-17, 0, 0, 8, "#ffe0ae") + line(0, 8, 17, 0, "#ffe0ae");
  }
  return (
    '<g data-material="' +
    m +
    '" transform="translate(0 -79)" role="img" aria-label="Carrying one ' +
    units[m] +
    '"><title>1 × ' +
    units[m] +
    "</title>" +
    piece +
    "</g>"
  );
}
// Tools pivot at the hand. The effect stays at the contact point.
function equipment(action: Action, carried?: Item) {
  const grip = line(12,-16,32,-40,"#743e22",5);
  const blade = "#b8d5d9";
  const head = (shape: string) => '<g class="tool">' + grip + shape + '</g>';
  const sparks = (color: string) => '<g class="chips">' + oval(31,-5,3,3,color) +
    oval(40,-9,2,2,color) + oval(47,-4,3,2,color) + '</g>';
  switch (action) {
    case "ore": return head('<path d="M22 -50Q43 -49 44 -26L34 -38Z" fill="#627888"/>') + sparks("#e5f5ff");
    case "wood": return head(poly([[29,-42],[46,-41],[40,-27],[27,-37]],blade,"#465567")) + sparks("#ffca70");
    case "clay": case "sand":
      return head(poly([[24,-39],[31,-50],[41,-50],[39,-39],[32,-33]],blade,"#465567")) +
        sparks(action === "sand" ? "#ffe89a" : "#c65c39");
    case "P": case "T":
      return '<g class="saw">' + rect(10,-20,12,10,"#954321",3) +
        rect(21,-18,30,7,blade) + [21,27,33,39,45].map(x =>
          poly([[x,-11],[x+5,-11],[x+2,-7]],blade)).join("") + '</g>' + sparks("#ffc963");
    case "B": case "G": case "S":
      return '<g class="heat">' + oval(29,-12,14,9,action==="G" ? "#89efff" : "#ff7928") +
        oval(30,-15,7,8,"#fff4a8") + '</g>' + line(12,-18,30,-12,"#4d4743",4) + sparks("#ffda4a");
    case "M": case "store": case "place": case "deck":
      return '<g class="setting">' + cube(25,-4,14,7,11,colors[action === "M" ? "M" : carried ?? "S"]) + '</g>';
    case "C": case "post":
      return head(rect(21,-46,24,12,"#465567",3)) + sparks(action==="C"?"#ffe697":"#af6f42");
    default: return "";
  }
}

export function worker(hat: string, shirt: string, name: string, items: Item[], action?: Action | "walk") {
  const short = Array.from(name).slice(0, 12).join("");
  const width = Math.max(48, short.length * 9 + 12);
  const a =
    oval(2, 0, 18, 6, "#35442c46") +
    '<g class="leg">' + rect(-10, -13, 8, 14, "#303a43", 2) + '</g><g class="leg other">' +
    rect(2, -13, 8, 14, "#303a43", 2) +
    '</g><g class="torso">' + rect(-13, -28, 26, 15, shirt, 4) +
    rect(-15, -21, 5, 10, "#edac76", 2) +
    rect(10, -21, 5, 10, "#edac76", 2) +
    rect(-8, -27, 4, 14, "#ffffffaa") +
    rect(4, -27, 4, 14, "#ffffffaa") +
    rect(-12, -44, 24, 19, "#ffcb94", 5) +
    rect(-13, -42, 5, 11, "#664032", 2) +
    rect(-4, -36, 3, 5, "#342c25", 1) +
    rect(6, -36, 3, 5, "#342c25", 1) +
    rect(-13, -53, 26, 14, hat, 6) +
    rect(-15, -43, 32, 5, hat, 2) +
    rect(-3, -55, 6, 13, "#ffffff4d", 2) +
    (action && action !== "walk" ? equipment(action, items[0]) : "") + "</g>" +
    rect(-width / 2, 6, width, 20, "#183b31de", 9) +
    label(0, 21, short, "white", 14);
  const scale = items.length > 2 ? 0.6 : 0.85;
  const grouped = items.length > 5;
  const visible = grouped ? [...new Set(items)] : items;
  const stack = visible.map((item, i) => {
    if (grouped) {
      const count = items.filter(value => value === item).length;
      return '<g transform="translate(' + (i - (visible.length - 1)/2) * 62 + ' 0)">' +
        cargo(item) + rect(11, -89, 29, 20, "#183b31", 7) + label(25, -74, String(count), "white", 14) + "</g>";
    }
    const dx = (i - (items.length - 1)/2) * 34 * scale;
    return '<g transform="translate(' + dx + ' ' + (-80 + 79*scale) + ') scale(' + scale + ')">' +
      cargo(item) + '</g>';
  }).join("");
  return '<g class="builder ' + (action ?? "idle") + '">' + a + stack + '</g>';
}
export function buildings(sites: Building[]) {
  let a = "";
  for (const b of sites) {
    const { x, y, w, h, z } = b,
      high = b.key === "tower",
      r = b.base * w;
    a +=
      diamond(x + 11, y + 10, r + 18, r / 2 + 10, "#38573636") +
      cube(x, y + 5, r + 10, r / 2 + 5, 6, ["#d8c6a9", "#c5ab8e", "#9e886e"]);
    if (z === 0) {
      const apex = y - b.levels * h;
      const ridge = high ? r : 2 * w;
      const outline = [
        [x - r, y],
        [x, y + r / 2],
        [x + r, y],
        [x, y - r / 2],
      ];
      a += '<g stroke="#31594a" stroke-width="2" stroke-dasharray="7 6" opacity=".65">';
      for (const [u, v] of outline) a += line(u, v, x + ((u - x) * ridge) / r, apex + ((v - y) * ridge) / r, "#31594a");
      a += diamond(x, apex, ridge, ridge / 2, high ? "#a6d9e89e" : "#f9d991", "#31594a") + "</g>";
    }
    // Completed floors are a shell. Only the active surface needs a cell map.
    for (let l = 0; l < z; l++) {
      const radius = side(b, l) * w,
        v = y - l * h;
      a += cube(x, v, radius, radius / 2, h, high ? colors.B : colors.C, "#6a502b42");
      if (high) {
        for (const dir of [-1, 1])
          for (let f = 0; f < 35; f++) {
            const u = x + dir * f * w,
              t = v + radius / 2 - (f * w) / 2;
            const m = kind(b, 34, 34 - f);
            a += poly(
              [
                [u, t],
                [u + dir * w, t - w / 2],
                [u + dir * w, t - w / 2 - h + 2],
                [u, t - h + 2],
              ],
              colors[m][dir === 1 ? 2 : 1],
            );
            if (m === "G") a += line(u, t - h + 6, u + dir * w, t - h + 11, "#ccfafa", 1);
          }
      } else if (l % 5 === 0) {
        for (let i = -radius + 16; i < radius; i += 16)
          a += line(x + i, v + (radius - Math.abs(i)) / 2, x + i, v + (radius - Math.abs(i)) / 2 - h, "#b67737", 1);
      }
    }
    if (z < b.levels) {
      const n = side(b),
        v = y - z * h;
      a += diamond(x, v, n * w, (n * w) / 2, high ? "#c3d6d4" : "#f9d991", "#836744");
      for (let i = 1; i < n; i++)
        for (const d of [-1, 1])
          a += line(x + d * i * w, v - ((n - i) * w) / 2, x - d * (n - i) * w, v + (i * w) / 2, "#76583155", 0.55);
      // Combine adjacent cells of one material into strips, even on a 150-wide tier.
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          if (i * n + j >= (b.cursor[kind(b, i, j)] ?? 0)) continue;
          const m = kind(b, i, j),
            start = j;
          while (j + 1 < n && i * n + j + 1 < (b.cursor[m] ?? 0) && kind(b, i, j + 1) === m) j++;
          const [u, t] = tile(b, i, start),
            [end, e] = tile(b, i, j);
          a += poly(
            [
              [u, t - w / 2],
              [u + w, t],
              [end, e + w / 2],
              [end - w, e],
            ],
            colors[m][1],
          );
        }
    }
    for (let l = 0; l < b.access + (b.post ? 1 : 0); l++) {
      const [u, v] = landing(b, l),
        [, t] = landing(b, l + 1);
      for (const d of [-1, 1]) a += line(u + d * 13, v, u + d * 13, t, "#865332", 4);
      if (l < b.access) {
        a += line(u - 13, v, u + 13, t, "#784a2b", 2) + line(u - 13, t, u + 13, v, "#784a2b", 2);
        a += line(u - 18, t, u + 18, t, "#ffd28c", 3);
      }
    }
    a += sign(x, y + r / 2 + 110, (high ? "Skyscraper" : "Pyramid") + " · " + b.base + "×" + b.base);
  }
  return a;
}

// A compact cab-over flatbed. Rotate the model on the ground plane before
// projecting it so the wheels stay down and the roof stays on top.
export function keiTruck(direction: number, items: Item[], name: string, accent: string) {
  const angle = direction * Math.PI / 4;
  const c = Math.cos(angle), s = Math.sin(angle);
  const point = (x: number, y: number, z: number): Point =>
    [x*c-y*s, (x*s+y*c)/2-z];
  const edge = "#263f49";
  const box = (x: number, y: number, z: number, l: number, w: number, h: number,
    top: string, side: string, end = side) => {
    const corners = (v: number) => [point(x,y,v), point(x+l,y,v), point(x+l,y+w,v), point(x,y+w,v)];
    const base = corners(z), roof = corners(z+h);
    const face = (a: number,b: number,color: string) =>
      poly([base[a],base[b],roof[b],roof[a]],color,edge,1.3);
    return face(c>0?2:0,c>0?3:1,side) + face(s>0?1:3,s>0?2:0,end) + poly(roof,top,edge,1.3);
  };
  let body = oval(0,4,70*Math.abs(c)+33*Math.abs(s),18+15*Math.abs(s),"#21392f50");
  for (const x of [-43,41]) for (const y of [-27,27]) {
    const [u,v] = point(x,y,11);
    body += oval(u,v,12,12,"#192e36") + oval(u,v,6,6,"#a4b9ba") + oval(u,v,3,3,edge);
  }
  body += box(-69,-31,13,138,62,11,"#64767c",edge);
  const paint = "#f4f4e5";
  let bed = box(-69,-31,24,80,62,6,"#87a0a0","#bdcac6");
  // The caption reports the full load even when the visible bed is full.
  const visible = Math.min(20, items.length);
  for (let i=0; i<visible; i++) {
    const k = s < 0 ? i : visible-1-i;
    const [top,side,end] = colors[items[k]];
    bed += box(-65+(k%4)*18,-25+Math.floor(k%8/4)*25,30+Math.floor(k/8)*15,17,23,15,top,side,end);
  }
  bed += box(-69,c>0?28:-31,28,80,3,13,paint,"#c0d0cf");
  if (s < 0) bed += box(-69,-31,25,4,62,17,paint,"#afc0bb","#c9d6d3");
  const cab = box(12,-32,23,56,64,24,paint,"#cfddd7",paint) +
    box(15,-30,47,49,60,25,"#b8e4e6","#366576","#264859") +
    box(12,-33,72,54,66,5,"#fffff6","#c0d5d3") +
    box(17,c>0?32:-34,37,48,2,6,accent,accent) +
    box(27,c>0?30:-32,47,4,2,25,paint,paint);
  body += s < 0 ? cab + bed : bed + cab;
  if (s > 0.01) {
    body += box(68,-15,28,2,30,9,edge,edge);
    for (const y of [-28,17]) body += box(68,y,32,3,11,8,"#fff8ca","#ffe68e");
    body += box(68,-32,17,4,64,7,"#adbabe","#455a5c");
  } else if (s < -0.01) {
    for (const y of [-29,18]) body += box(-72,y,26,3,11,7,"#ff8763","#d24b33");
  }
  const caption = Array.from(name).slice(0,12).join("") + (items.length ? " · " + items.length : "");
  const width = Math.max(70,caption.length*9+16);
  return '<g data-facing="'+direction+'">' + body + rect(-width/2,47,width,23,"#16382c",10) +
    label(0,64,caption,"white",15) + "</g>";
}

export function warehouses(world: World) {
  let art = "";
  for (const stop of [...Object.values(outerStops), "hubBin"] as const) {
    const [,x,y] = stations[stop];
    const [u,v] = loadingBay(stop);
    const central = stop === "hubBin";
    const dir = u > x ? 1 : -1;
    art += line(x,y,u,v,"#eddaae",84) + line(x,y,u,v,"#fffcdd",3);
    art += diamond(u,v,106,53,"#adb8a4","#fff3c2");
    const bins = resources.filter(r => central || outerStops[r] === stop);
    for (const [i,r] of bins.entries()) {
      const px = u + dir*162 + (i%2)*155, py = v + Math.floor(i/2)*126;
      const count = central ? world.stock[r] : world.outer[r];
      art += cube(px,py,64,32,11,colors.P);
      // Each visible crate represents up to twenty units. Signs show exact stock.
      const crates = Math.ceil(20 * Math.min(count, capacity) / capacity);
      for (let n=0; n<crates; n++) {
        const a = n%3-1, b = Math.floor(n%9/3)-1;
        art += cube(px+(a-b)*19,py-12+(a+b)*9.5-Math.floor(n/9)*17,18,9,17,colors[r]);
      }
      art += sign(px,py+58,names[r]+" · "+count);
    }
    art += sign(u+(central?232:dir*162),v-90,central?"Central depot":"Outer depot");
  }
  return art;
}
