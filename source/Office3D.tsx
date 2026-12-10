import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from './three.module.js';

type Office = { id: string; name: string; kind: string; ownerId: string; accent: string; x: number; y: number; desc: string; duties: string[]; demo: boolean };
type Member = { id: string; name: string; title: string; duty: string; officeId: string; demo: boolean };
type Task = { id: string; title: string; officeId: string; memberId: string; trendById: string; status: string; spec: string; demo: boolean };
type Data = { offices: Office[]; members: Member[]; tasks: Task[] };

const SX = 30;
const SZ = 26;
const ROOM_W = 6.4;
const ROOM_D = 4.8;
const WALL_H = 1.9;
const WALL_T = 0.14;
const SPEED = 3.1;
const SEAT_X = [-1.8, 0, 1.8];

const STATUS_LABEL: Record<string, string> = { inbox: 'وارد', doing: 'شغال', review: 'مراجعة', done: 'خلص' };
const STATUS_NEXT: Record<string, string | null> = { inbox: 'doing', doing: 'review', review: 'done', done: null };

const SKIN = ['#F0D3B2', '#E2B78F', '#C99268', '#F7E3CC', '#B27C56'];
const HAIR = ['#4A3628', '#6B4A2E', '#2E2620', '#8A6440', '#9A6B3E', '#5C4630'];
const SHIRT = ['#C56B3E', '#2E6E72', '#6E8B5A', '#A34E5B', '#B0873A', '#5C6B8A', '#8E4429', '#7A4A32', '#3F6B5A', '#B4562F', '#8A6A8C', '#4A5D4E'];

const worldOf = (o: Office) => new THREE.Vector3((o.x / 100 - 0.5) * SX, 0, (o.y / 100 - 0.5) * SZ);
const GAP_X = 1.5;
const GAP_Z = 1.4;
function gridPos(i: number, total: number, portrait: boolean) {
    const cols = portrait ? 2 : 5;
    const rows = Math.ceil(total / cols);
    const col = i % cols;
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? total - row * cols : cols;
    const shift = (cols - inRow) / 2;
    const stepX = ROOM_W + GAP_X;
    const stepZ = ROOM_D + GAP_Z;
    return new THREE.Vector3((col + shift - (cols - 1) / 2) * stepX, 0, (row - (rows - 1) / 2) * stepZ);
}
const lerpHex = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

/* ---------- geometry helpers: merge many boxes into one vertex-coloured mesh ---------- */
type Box = { w: number; h: number; d: number; x: number; y: number; z: number; c?: string; ry?: number; rz?: number };
function boxGeo(b: Box) {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d).toNonIndexed();
    if (b.rz) g.rotateZ(b.rz);
    if (b.ry) g.rotateY(b.ry);
    g.translate(b.x, b.y, b.z);
    if (b.c) {
        const col = new THREE.Color(b.c);
        const n = g.attributes.position.count;
        const arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i += 1) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    return g;
}
function cylGeo(r1: number, r2: number, h: number, x: number, y: number, z: number, c: string, seg = 10) {
    const g = new THREE.CylinderGeometry(r1, r2, h, seg, 1).toNonIndexed();
    g.translate(x, y, z);
    const col = new THREE.Color(c);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
}
function sphGeo(r: number, x: number, y: number, z: number, c: string, ws = 10, hs = 8, theta = Math.PI) {
    const g = new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, theta).toNonIndexed();
    g.translate(x, y, z);
    const col = new THREE.Color(c);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
}
function mergeGeos(list: THREE.BufferGeometry[]) {
    let total = 0;
    list.forEach((g) => { total += g.attributes.position.count; });
    const pos = new Float32Array(total * 3);
    const nor = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const uv = new Float32Array(total * 2);
    let o = 0;
    for (const g of list) {
        const n = g.attributes.position.count;
        pos.set(g.attributes.position.array as any, o * 3);
        nor.set(g.attributes.normal.array as any, o * 3);
        if (g.attributes.color) col.set(g.attributes.color.array as any, o * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array as any, o * 2);
        o += n;
        g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.computeBoundingSphere();
    return out;
}

/* ---------- procedural textures (small canvases, no image files) ---------- */
function canvasTex(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void, repeat = 1) {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d')!;
    draw(ctx, size);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = 1;
    return tex;
}
function makeTextures() {
    const wood = canvasTex(128, (c, s) => {
        c.fillStyle = '#B9885A';
        c.fillRect(0, 0, s, s);
        for (let i = 0; i < 90; i += 1) {
            const y = Math.random() * s;
            c.strokeStyle = `rgba(${90 + Math.random() * 40},${58 + Math.random() * 26},${28 + Math.random() * 20},${0.05 + Math.random() * 0.13})`;
            c.lineWidth = 0.6 + Math.random() * 1.6;
            c.beginPath();
            c.moveTo(0, y);
            c.bezierCurveTo(s * 0.3, y + (Math.random() - 0.5) * 7, s * 0.7, y + (Math.random() - 0.5) * 7, s, y + (Math.random() - 0.5) * 4);
            c.stroke();
        }
        for (let i = 0; i < 3; i += 1) {
            c.strokeStyle = 'rgba(70,44,22,0.16)';
            c.lineWidth = 2;
            c.beginPath();
            c.moveTo((i + 1) * s / 4, 0);
            c.lineTo((i + 1) * s / 4 + 2, s);
            c.stroke();
        }
    });
    const tiles = canvasTex(256, (c, s) => {
        c.fillStyle = '#E4D3BB';
        c.fillRect(0, 0, s, s);
        const step = s / 4;
        for (let i = 0; i < 340; i += 1) {
            const x = Math.random() * s;
            const y = Math.random() * s;
            const r = 0.6 + Math.random() * 2.2;
            const palette = ['#C9B79B', '#B7A88F', '#DCCBB2', '#A9987F', '#EADCC6'];
            c.fillStyle = palette[Math.floor(Math.random() * palette.length)];
            c.globalAlpha = 0.5 + Math.random() * 0.4;
            c.beginPath();
            c.arc(x, y, r, 0, Math.PI * 2);
            c.fill();
        }
        c.globalAlpha = 1;
        c.strokeStyle = 'rgba(120,96,68,0.30)';
        c.lineWidth = 1.6;
        for (let i = 0; i <= 4; i += 1) {
            c.beginPath(); c.moveTo(i * step, 0); c.lineTo(i * step, s); c.stroke();
            c.beginPath(); c.moveTo(0, i * step); c.lineTo(s, i * step); c.stroke();
        }
    }, 3);
    const paint = canvasTex(128, (c, s) => {
        c.fillStyle = '#F3E6D2';
        c.fillRect(0, 0, s, s);
        for (let i = 0; i < 900; i += 1) {
            c.fillStyle = `rgba(${200 + Math.random() * 40},${180 + Math.random() * 40},${150 + Math.random() * 40},${0.05 + Math.random() * 0.09})`;
            c.fillRect(Math.random() * s, Math.random() * s, 2, 2);
        }
    });
    const fabric = canvasTex(64, (c, s) => {
        c.fillStyle = '#8C7A66';
        c.fillRect(0, 0, s, s);
        for (let i = 0; i < s; i += 2) {
            c.fillStyle = i % 4 === 0 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
            c.fillRect(i, 0, 1, s);
            c.fillRect(0, i, s, 1);
        }
    }, 2);
    const rug = canvasTex(128, (c, s) => {
        c.fillStyle = '#FFFFFF';
        c.fillRect(0, 0, s, s);
        for (let i = 0; i < s; i += 8) {
            c.fillStyle = i % 16 === 0 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.16)';
            c.fillRect(0, i, s, 4);
        }
        c.strokeStyle = 'rgba(0,0,0,0.10)';
        c.lineWidth = 4;
        c.strokeRect(3, 3, s - 6, s - 6);
    }, 2);
    return { wood, tiles, paint, fabric, rug };
}

/* ---------- furniture ---------- */
type RoomGeo = { paint: THREE.BufferGeometry[]; wood: THREE.BufferGeometry[]; props: THREE.BufferGeometry[]; glass: THREE.BufferGeometry[] };
const WOOD = '#FFFFFF';
const METAL = '#6A6058';
const DARK = '#3B3330';

function addDesk(g: RoomGeo, x: number, z: number, ry: number, accent: string) {
    g.wood.push(boxGeo({ w: 1.5, h: 0.07, d: 0.82, x, y: 0.74, z, c: WOOD, ry }));
    g.wood.push(boxGeo({ w: 1.42, h: 0.2, d: 0.06, x, y: 0.62, z: z + 0.34, c: '#EFE2CC', ry }));
    for (const sx of [-0.66, 0.66]) {
        for (const sz of [-0.32, 0.32]) {
            g.props.push(boxGeo({ w: 0.06, h: 0.72, d: 0.06, x: x + sx, y: 0.36, z: z + sz, c: METAL }));
        }
    }
    g.props.push(boxGeo({ w: 0.48, h: 0.3, d: 0.03, x, y: 0.98, z: z - 0.22, c: DARK }));
    g.props.push(boxGeo({ w: 0.06, h: 0.14, d: 0.06, x, y: 0.82, z: z - 0.2, c: METAL }));
    g.props.push(boxGeo({ w: 0.22, h: 0.02, d: 0.14, x, y: 0.79, z: z - 0.2, c: METAL }));
    g.props.push(boxGeo({ w: 0.26, h: 0.012, d: 0.2, x: x - 0.34, y: 0.78, z: z + 0.1, c: '#FFF8EC', ry: 0.2 }));
    g.props.push(boxGeo({ w: 0.2, h: 0.01, d: 0.16, x: x - 0.3, y: 0.79, z: z + 0.06, c: '#F4E7D2', ry: -0.3 }));
    g.props.push(cylGeo(0.045, 0.04, 0.1, x + 0.42, 0.82, z + 0.14, accent, 8));
}

function addChair(g: RoomGeo, x: number, z: number, ry: number, accent: string) {
    const seat = lerpHex(accent, '#2B2320', 0.12);
    g.props.push(boxGeo({ w: 0.46, h: 0.07, d: 0.46, x, y: 0.45, z, c: seat }));
    g.props.push(boxGeo({ w: 0.44, h: 0.44, d: 0.07, x, y: 0.68, z: z + 0.2, c: seat }));
    g.props.push(cylGeo(0.045, 0.045, 0.36, x, 0.24, z, METAL, 8));
    g.props.push(boxGeo({ w: 0.4, h: 0.04, d: 0.4, x, y: 0.05, z, c: METAL }));
}

function addShelf(g: RoomGeo, x: number, z: number, w: number) {
    g.wood.push(boxGeo({ w, h: 1.3, d: 0.06, x, y: 0.65, z: z - 0.12, c: '#E8D6BC' }));
    g.wood.push(boxGeo({ w: 0.06, h: 1.3, d: 0.3, x: x - w / 2, y: 0.65, z, c: WOOD }));
    g.wood.push(boxGeo({ w: 0.06, h: 1.3, d: 0.3, x: x + w / 2, y: 0.65, z, c: WOOD }));
    for (let i = 0; i < 3; i += 1) {
        g.wood.push(boxGeo({ w: w - 0.1, h: 0.05, d: 0.3, x, y: 0.32 + i * 0.42, z, c: '#F0E0C6' }));
        let bx = x - w / 2 + 0.14;
        let k = 0;
        while (bx < x + w / 2 - 0.16) {
            const hh = 0.16 + ((i * 7 + k) % 5) * 0.016;
            g.props.push(boxGeo({ w: 0.05 + (k % 3) * 0.012, h: hh, d: 0.2, x: bx, y: 0.35 + i * 0.42 + hh / 2, z, c: SHIRT[(k + i) % SHIRT.length] }));
            bx += 0.075;
            k += 1;
        }
    }
}

function addPlant(g: RoomGeo, x: number, z: number) {
    g.props.push(cylGeo(0.17, 0.13, 0.26, x, 0.13, z, '#B5714C', 9));
    g.props.push(cylGeo(0.15, 0.15, 0.03, x, 0.26, z, '#5E4632', 9));
    const leaf = ['#4E7A4A', '#3F6B45', '#5C8A52'];
    for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        g.props.push(sphGeo(0.17, x + Math.cos(a) * 0.11, 0.46 + (i % 3) * 0.07, z + Math.sin(a) * 0.11, leaf[i % 3], 7, 5));
    }
    g.props.push(sphGeo(0.15, x, 0.66, z, '#4E7A4A', 7, 5));
}

function addRoundTable(g: RoomGeo, x: number, z: number) {
    g.wood.push(cylGeo(0.55, 0.55, 0.06, x, 0.7, z, WOOD, 14));
    g.props.push(cylGeo(0.06, 0.06, 0.66, x, 0.36, z, METAL, 8));
    g.props.push(cylGeo(0.3, 0.34, 0.04, x, 0.04, z, METAL, 12));
    for (let i = 0; i < 3; i += 1) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        g.props.push(boxGeo({ w: 0.36, h: 0.05, d: 0.36, x: x + Math.cos(a) * 0.85, y: 0.44, z: z + Math.sin(a) * 0.85, c: '#8E7A62', ry: a }));
    }
}

function addBoard(g: RoomGeo, x: number, z: number, w: number, kind: 'white' | 'cork') {
    const face = kind === 'white' ? '#F7F4EC' : '#C39A6B';
    g.props.push(boxGeo({ w, h: 0.92, d: 0.05, x, y: 1.15, z, c: face }));
    g.props.push(boxGeo({ w: w + 0.06, h: 0.06, d: 0.07, x, y: 1.62, z, c: METAL }));
    g.props.push(boxGeo({ w: w + 0.06, h: 0.06, d: 0.07, x, y: 0.68, z, c: METAL }));
    if (kind === 'white') {
        for (let i = 0; i < 4; i += 1) {
            g.props.push(boxGeo({ w: 0.22 + (i % 2) * 0.1, h: 0.03, d: 0.01, x: x - w / 2 + 0.24 + i * 0.3, y: 1.36 - (i % 3) * 0.16, z: z + 0.035, c: ['#C4543E', '#2E6E72', '#B0873A'][i % 3] }));
        }
    } else {
        for (let i = 0; i < 6; i += 1) {
            g.props.push(boxGeo({ w: 0.12, h: 0.12, d: 0.01, x: x - w / 2 + 0.2 + (i % 4) * 0.26, y: 1.42 - Math.floor(i / 4) * 0.26, z: z + 0.035, c: ['#F3E2C4', '#E8C87A', '#D8E4DA'][i % 3] }));
        }
    }
}

function addTray(g: RoomGeo, x: number, z: number, accent: string) {
    g.props.push(boxGeo({ w: 0.62, h: 0.1, d: 0.44, x, y: 0.05, z, c: lerpHex(accent, '#2B2320', 0.25) }));
    g.props.push(boxGeo({ w: 0.5, h: 0.02, d: 0.34, x, y: 0.11, z, c: '#FFF8EC' }));
    g.props.push(boxGeo({ w: 0.44, h: 0.02, d: 0.3, x: x + 0.02, y: 0.13, z: z - 0.02, c: '#F1E3CC' }));
}

function addSign(g: RoomGeo, x: number, z: number, accent: string) {
    g.props.push(boxGeo({ w: 1.5, h: 0.05, d: 0.42, x, y: 0.03, z, c: lerpHex(accent, '#0E0A07', 0.55) }));
    g.props.push(boxGeo({ w: 1.34, h: 0.03, d: 0.28, x, y: 0.06, z, c: lerpHex(accent, '#E8C87A', 0.45) }));
}

/* office printer: body, paper tray, a sheet coming out, and a small panel */
function addPrinter(g: RoomGeo, x: number, z: number, accent: string) {
    const body = lerpHex(accent, '#2B2320', 0.55);
    g.props.push(boxGeo({ w: 0.96, h: 0.5, d: 0.72, x, y: 0.25, z, c: body }));
    g.props.push(boxGeo({ w: 0.88, h: 0.06, d: 0.64, x, y: 0.53, z, c: lerpHex(accent, '#1B1512', 0.35) }));
    g.props.push(boxGeo({ w: 0.6, h: 0.03, d: 0.42, x, y: 0.58, z: z + 0.02, c: '#FFF8EC' }));
    g.props.push(boxGeo({ w: 0.34, h: 0.02, d: 0.26, x: x + 0.06, y: 0.62, z: z - 0.06, c: '#F4E7D2' }));
    g.props.push(boxGeo({ w: 0.2, h: 0.1, d: 0.02, x, y: 0.32, z: z + 0.37, c: '#E8C87A' }));
    g.props.push(boxGeo({ w: 0.72, h: 0.22, d: 0.52, x, y: 0.11, z: z + 0.62, c: '#5E4632' }));
    for (let i = 0; i < 4; i += 1) {
        g.props.push(boxGeo({ w: 0.54, h: 0.02, d: 0.4, x, y: 0.24 + i * 0.024, z: z + 0.62, c: i % 2 ? '#FFF8EC' : '#F1E3CC' }));
    }
}

/* a short stack of printed books, spine first */
function addBookStack(g: RoomGeo, x: number, z: number, accent: string) {
    const covers = [lerpHex(accent, '#E8C87A', 0.4), lerpHex(accent, '#0E0A07', 0.25), lerpHex(accent, '#FBF1DE', 0.55), lerpHex(accent, '#E8C87A', 0.15)];
    covers.forEach((c, i) => {
        g.props.push(boxGeo({ w: 0.62 - i * 0.02, h: 0.075, d: 0.44, x: x + i * 0.02, y: 0.04 + i * 0.08, z: z - i * 0.02, c, ry: (i % 2 ? 1 : -1) * 0.09 }));
        g.props.push(boxGeo({ w: 0.58 - i * 0.02, h: 0.03, d: 0.4, x: x + i * 0.02, y: 0.04 + i * 0.08, z: z - i * 0.02 + 0.06, c: '#FFF8EC', ry: (i % 2 ? 1 : -1) * 0.09 }));
    });
}

const ROOM_STYLE: Record<string, { layout: 'row' | 'l' | 'pair' | 'cluster'; shelf: boolean; board: 'white' | 'cork' | 'none'; plant: boolean; table: boolean; glass: boolean }> = {
    manager: { layout: 'pair', shelf: true, board: 'cork', plant: true, table: true, glass: true },
    deputy: { layout: 'pair', shelf: false, board: 'cork', plant: true, table: false, glass: true },
    social: { layout: 'row', shelf: false, board: 'cork', plant: true, table: false, glass: false },
    digital: { layout: 'row', shelf: true, board: 'none', plant: false, table: false, glass: false },
    books: { layout: 'row', shelf: true, board: 'none', plant: true, table: false, glass: false },
    stickers: { layout: 'l', shelf: false, board: 'none', plant: false, table: true, glass: false },
    trends: { layout: 'row', shelf: false, board: 'white', plant: true, table: false, glass: false },
    channels: { layout: 'row', shelf: false, board: 'white', plant: false, table: false, glass: false },
    review: { layout: 'row', shelf: false, board: 'white', plant: false, table: true, glass: true },
    cs: { layout: 'cluster', shelf: false, board: 'cork', plant: true, table: true, glass: false },
    kdp: { layout: 'row', shelf: true, board: 'white', plant: false, table: false, glass: false },
};

function roomFurniture(o: Office, c: THREE.Vector3): { geo: RoomGeo; seats: [number, number, number][] } {
    const g: RoomGeo = { paint: [], wood: [], props: [], glass: [] };
    const st = ROOM_STYLE[o.id] ?? { layout: 'row', shelf: false, board: 'none', plant: false, table: false, glass: false };
    const seats: [number, number, number][] = [];
    if (st.layout === 'row') {
        for (let i = 0; i < 3; i += 1) seats.push([c.x + SEAT_X[i], c.z + 0.1, 0]);
    } else if (st.layout === 'l') {
        seats.push([c.x - 1.7, c.z + 0.1, 0], [c.x + 0.1, c.z + 0.1, 0], [c.x + 1.75, c.z - 0.9, Math.PI / 2]);
    } else if (st.layout === 'pair') {
        seats.push([c.x - 1.1, c.z + 0.1, 0], [c.x + 1.1, c.z + 0.1, 0], [c.x, c.z - 1.5, Math.PI]);
    } else {
        seats.push([c.x - 1.5, c.z + 0.9, 0], [c.x + 1.5, c.z + 0.9, 0], [c.x, c.z - 0.9, Math.PI]);
    }
    seats.forEach(([x, z, ry]) => { addDesk(g, x, z, ry, o.accent); addChair(g, x, z + (ry ? -0.85 : 0.85), ry, o.accent); });
    if (st.shelf) addShelf(g, c.x + ROOM_W / 2 - 0.9, c.z - ROOM_D / 2 + 0.35, 1.6);
    if (st.board !== 'none') addBoard(g, c.x - ROOM_W / 2 + 0.1, c.z - ROOM_D / 2 + 0.28, 1.7, st.board);
    if (st.plant) addPlant(g, c.x - ROOM_W / 2 + 0.55, c.z + ROOM_D / 2 - 0.6);
    if (st.table) addRoundTable(g, c.x + ROOM_W / 2 - 1.2, c.z + 1.2);
    if (st.glass) {
        g.glass.push(boxGeo({ w: 0.04, h: 1.25, d: 1.9, x: c.x + ROOM_W / 2 - 0.02, y: 0.62, z: c.z + 0.9 }));
        g.props.push(boxGeo({ w: 0.07, h: 0.06, d: 1.9, x: c.x + ROOM_W / 2 - 0.02, y: 1.28, z: c.z + 0.9, c: METAL }));
    }
    addTray(g, c.x - ROOM_W / 2 + 0.75, c.z + ROOM_D / 2 - 0.7, o.accent);
    if (o.id === 'kdp') {
        addPrinter(g, c.x + 1.6, c.z + 1.7, o.accent);
        addBookStack(g, c.x - 1.5, c.z + 1.75, o.accent);
    }
    addSign(g, c.x, c.z - ROOM_D / 2 + 0.02, o.accent);
    return { geo: g, seats };
}

/* ---------- people ---------- */
function personMesh(i: number, accent: string) {
    const skin = SKIN[i % SKIN.length];
    const hair = HAIR[(i * 3) % HAIR.length];
    const shirt = lerpHex(SHIRT[i % SHIRT.length], accent, 0.18);
    const pants = lerpHex('#4A4038', SHIRT[(i + 5) % SHIRT.length], 0.25);
    const shoe = '#332C28';
    const group = new THREE.Group();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const style = i % 4;
    const bodyParts: THREE.BufferGeometry[] = [
        boxGeo({ w: 0.3, h: 0.16, d: 0.19, x: 0, y: 0.9, z: 0, c: pants }),
        boxGeo({ w: 0.36, h: 0.36, d: 0.23, x: 0, y: 1.16, z: 0, c: shirt }),
        boxGeo({ w: 0.44, h: 0.1, d: 0.24, x: 0, y: 1.36, z: 0, c: shirt }),
        cylGeo(0.055, 0.055, 0.06, 0, 1.41, 0, skin, 7),
        sphGeo(0.175, 0, 1.56, 0, skin, 12, 10),
    ];
    if (style === 0) bodyParts.push(sphGeo(0.183, 0, 1.57, 0, hair, 12, 8, Math.PI * 0.55));
    if (style === 1) {
        bodyParts.push(sphGeo(0.184, 0, 1.57, 0, hair, 12, 8, Math.PI * 0.5));
        bodyParts.push(sphGeo(0.12, 0, 1.6, -0.15, hair, 10, 8));
    }
    if (style === 2) {
        bodyParts.push(sphGeo(0.186, 0, 1.57, 0, hair, 12, 8, Math.PI * 0.45));
        bodyParts.push(boxGeo({ w: 0.26, h: 0.34, d: 0.13, x: 0, y: 1.38, z: -0.14, c: hair }));
    }
    if (style === 3) bodyParts.push(sphGeo(0.178, 0, 1.59, 0.02, hair, 12, 7, Math.PI * 0.4));
    const body = new THREE.Mesh(mergeGeos(bodyParts), mat);
    body.castShadow = true;
    group.add(body);

    const armGeo = () => mergeGeos([
        boxGeo({ w: 0.09, h: 0.26, d: 0.1, x: 0, y: -0.14, z: 0, c: shirt }),
        boxGeo({ w: 0.08, h: 0.24, d: 0.09, x: 0, y: -0.38, z: 0.01, c: skin }),
    ]);
    const armL = new THREE.Mesh(armGeo(), mat);
    armL.position.set(-0.23, 1.4, 0);
    armL.castShadow = true;
    const armR = new THREE.Mesh(armGeo(), mat);
    armR.position.set(0.23, 1.4, 0);
    armR.castShadow = true;
    group.add(armL, armR);

    const thighGeo = mergeGeos([boxGeo({ w: 0.13, h: 0.4, d: 0.15, x: 0, y: -0.2, z: 0, c: pants })]);
    const shinGeo = mergeGeos([
        boxGeo({ w: 0.11, h: 0.36, d: 0.12, x: 0, y: -0.18, z: 0, c: pants }),
        boxGeo({ w: 0.12, h: 0.06, d: 0.24, x: 0, y: -0.38, z: 0.04, c: shoe }),
    ]);
    const mkLeg = (side: number) => {
        const thigh = new THREE.Mesh(thighGeo, mat);
        thigh.position.set(side * 0.09, 0.88, 0);
        thigh.castShadow = true;
        const shin = new THREE.Mesh(shinGeo, mat);
        shin.position.set(0, -0.4, 0);
        shin.castShadow = true;
        thigh.add(shin);
        return { thigh, shin };
    };
    const L = mkLeg(-1);
    const R = mkLeg(1);
    group.add(L.thigh, R.thigh);
    return { group, body, armL, armR, thighL: L.thigh, thighR: R.thigh, shinL: L.shin, shinR: R.shin };
}

type Props = {
    data: Data;
    selectedOffice: string;
    selectedMember: string;
    onSelectOffice: (id: string) => void;
    onSelectMember: (id: string) => void;
    onMove: (id: string, status: string) => void;
};

const seatPose = (x: number, z: number, ry: number) => {
    if (Math.abs(ry - Math.PI / 2) < 0.01) return { x: x - 0.85, z, facing: Math.PI / 2 };
    if (Math.abs(ry - Math.PI) < 0.01) return { x, z: z - 0.85, facing: 0 };
    return { x, z: z + 0.85, facing: Math.PI };
};

export function Office3D({ data, selectedOffice, selectedMember, onSelectOffice, onSelectMember, onMove }: Props) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const overlayRef = useRef<HTMLDivElement | null>(null);
    const apiRef = useRef<any>(null);
    const dataRef = useRef<Data>(data);
    const selRef = useRef({ office: selectedOffice, member: selectedMember });
    const [states, setStates] = useState<Record<string, string>>({});
    const [carrierText, setCarrierText] = useState('');
    const [flowing, setFlowing] = useState('');
    const [showHint, setShowHint] = useState(true);
    const flowTimer = useRef<any>(null);

    dataRef.current = data;
    selRef.current = { office: selectedOffice, member: selectedMember };

    useEffect(() => {
        const host = hostRef.current!;
        const overlay = overlayRef.current!;
        const tex = makeTextures();
        const scene = new THREE.Scene();
        scene.background = null;
        

        const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, -400, 600);
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
        renderer.setClearColor(0x000000, 0);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        renderer.shadowMap.enabled = false;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.setSize(host.clientWidth || 320, host.clientHeight || 380, false);
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.style.touchAction = 'none';
        host.appendChild(renderer.domElement);

        // warm interior lighting: dim ambient, one soft key with shadows, one cool fill
        scene.add(new THREE.AmbientLight(0xFFF0DC, 0.82));
        scene.add(new THREE.HemisphereLight(0xFFF6E6, 0x6A5440, 0.5));
        const key = new THREE.DirectionalLight(0xFFE9C8, 0.8);
        key.position.set(10, 17, 9);
        key.castShadow = false;
        key.shadow.mapSize.set(1024, 1024);
        key.shadow.camera.left = -19;
        key.shadow.camera.right = 19;
        key.shadow.camera.top = 19;
        key.shadow.camera.bottom = -19;
        key.shadow.camera.near = 2;
        key.shadow.camera.far = 60;
        key.shadow.bias = -0.0006;
        key.shadow.normalBias = 0.02;
        scene.add(key);
        scene.add(key.target);
        const fill = new THREE.DirectionalLight(0xE8EEF2, 0.22);
        fill.position.set(-12, 8, -7);
        scene.add(fill);

        const matWood = new THREE.MeshLambertMaterial({ map: tex.wood, vertexColors: true });
        const matPaint = new THREE.MeshLambertMaterial({ map: tex.paint, vertexColors: true });
        const matProp = new THREE.MeshLambertMaterial({ vertexColors: true });
        const matGlass = new THREE.MeshLambertMaterial({ color: '#CFE3E0', transparent: true, opacity: 0.32, depthWrite: false });
        const matFloor = new THREE.MeshLambertMaterial({ map: tex.tiles, color: '#E9D8BF' });
        const matRug = new THREE.MeshLambertMaterial({ map: tex.rug, color: '#E4C9A8' });
        const matFabric = new THREE.MeshLambertMaterial({ map: tex.fabric, vertexColors: true });

        const groundTex = tex.tiles.clone();
        groundTex.needsUpdate = true;
        groundTex.repeat.set(26, 26);
        const matGround = new THREE.MeshLambertMaterial({ map: groundTex, color: '#2A2018' });
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), matGround);
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.34;
        ground.receiveShadow = true;
        ground.visible = false;
        scene.add(ground);

        // the office block sits on its own tiled plate, sized to the rooms that actually exist
        const plinthTex = tex.tiles.clone();
        plinthTex.needsUpdate = true;
        plinthTex.repeat.set(7, 6);
        const plinth = new THREE.Mesh(
            new THREE.BoxGeometry(1, 0.34, 1),
            new THREE.MeshLambertMaterial({ map: plinthTex, color: '#C4AE92' }),
        );
        plinth.position.set(0, -0.17, 0);
        plinth.receiveShadow = true;
        plinth.visible = false;
        scene.add(plinth);
        const plate = { minX: -12, maxX: 12, minZ: -10, maxZ: 10 };
        function layoutPlate() {
            const cs = [...rooms.values()].map((r) => r.center);
            if (!cs.length) return;
            plate.minX = Math.min(...cs.map((c) => c.x)) - ROOM_W / 2 - 0.9;
            plate.maxX = Math.max(...cs.map((c) => c.x)) + ROOM_W / 2 + 0.9;
            plate.minZ = Math.min(...cs.map((c) => c.z)) - ROOM_D / 2 - 0.9;
            plate.maxZ = Math.max(...cs.map((c) => c.z)) + ROOM_D / 2 + 0.9;
            plinth.scale.set(plate.maxX - plate.minX, 1, plate.maxZ - plate.minZ);
            plinth.position.set((plate.minX + plate.maxX) / 2, -0.17, (plate.minZ + plate.maxZ) / 2);
            plinthTex.repeat.set((plate.maxX - plate.minX) / 3.4, (plate.maxZ - plate.minZ) / 3.4);
            plinthTex.needsUpdate = true;
        }

        const poolTex = canvasTex(128, (c, s) => {
            const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
            g.addColorStop(0, 'rgba(255,214,158,0.42)');
            g.addColorStop(0.45, 'rgba(255,198,138,0.16)');
            g.addColorStop(1, 'rgba(255,190,130,0)');
            c.fillStyle = g;
            c.fillRect(0, 0, s, s);
        });
        const pool = new THREE.Mesh(
            new THREE.PlaneGeometry(96, 96),
            new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
        );
        pool.rotation.x = -Math.PI / 2;
        pool.position.set(0, -0.32, 0);
        pool.visible = false;
        scene.add(pool);

        const shadowTex = canvasTex(64, (c, s) => {
            const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
            g.addColorStop(0, 'rgba(52,34,16,0.42)');
            g.addColorStop(0.5, 'rgba(52,34,16,0.2)');
            g.addColorStop(1, 'rgba(52,34,16,0)');
            c.fillStyle = g;
            c.fillRect(0, 0, s, s);
        });
        const matBlob = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });

        type RoomRt = { id: string; group: THREE.Group; center: THREE.Vector3; door: THREE.Vector3; desks: [number, number, number][]; ring: THREE.Mesh; floorMesh: THREE.Mesh };
        type PersonRt = {
            id: string; group: THREE.Group; officeId: string; seat: THREE.Vector3; facing: number;
            pos: THREE.Vector3; mode: 'seat' | 'walk' | 'handoff'; path: THREE.Vector3[]; leg: number;
            back: THREE.Vector3[]; carrying: string; standUntil: number; idleAt: number; phase: number;
            ring: THREE.Mesh; body: THREE.Mesh; armL: THREE.Mesh; armR: THREE.Mesh;
            thighL: THREE.Mesh; thighR: THREE.Mesh; shinL: THREE.Mesh; shinR: THREE.Mesh; walking: boolean;
        };

        const rooms = new Map<string, RoomRt>();
        const layout = new Map<string, THREE.Vector3>();
        function layoutOf(o: Office) {
            const p = layout.get(o.id);
            if (p) return p;
            return worldOf(o);
        }
        function relayout(offices: Office[]) {
            const portrait = (host.clientWidth || 320) / (host.clientHeight || 380) < 0.95;
            layout.clear();
            offices.forEach((o, i) => layout.set(o.id, gridPos(i, offices.length, portrait)));
        }
        const people = new Map<string, PersonRt>();
        const statusOf = new Map<string, string>();
        const pickables: THREE.Object3D[] = [];
        const trips: { personId: string; receiver: string; title: string }[] = [];

        function buildRoom(o: Office) {
            const c = layoutOf(o);
            const group = new THREE.Group();
            const wallCol = lerpHex(o.accent, '#FBF1DE', 0.84);
            const floorCol = lerpHex(o.accent, '#15100C', 0.3);

            const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(ROOM_W, 0.36, ROOM_D), matFloor.clone());
            (floorMesh.material as any).color = new THREE.Color(floorCol);
            floorMesh.position.set(c.x, -0.18, c.z);
            floorMesh.receiveShadow = true;
            floorMesh.userData.officeId = o.id;
            group.add(floorMesh);
            pickables.push(floorMesh);

            const rug = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W * 0.8, ROOM_D * 0.68), matRug.clone());
            (rug.material as any).color = new THREE.Color(lerpHex(o.accent, '#0F0B08', 0.18));
            rug.rotation.x = -Math.PI / 2;
            rug.position.set(c.x, 0.012, c.z + 0.35);
            rug.receiveShadow = true;
            group.add(rug);

            const blob = new THREE.Mesh(new THREE.PlaneGeometry(ROOM_W + 2, ROOM_D + 2), matBlob);
            blob.rotation.x = -Math.PI / 2;
            blob.position.set(c.x, 0.004, c.z);
            blob.renderOrder = -1;
            group.add(blob);

            const { geo, seats } = roomFurniture(o, c);
            const trim = lerpHex(o.accent, '#E8C87A', 0.5);
            const T = 0.09;
            geo.paint.push(boxGeo({ w: ROOM_W, h: T, d: 0.1, x: c.x, y: T / 2, z: c.z - ROOM_D / 2 + 0.05, c: trim }));
            geo.paint.push(boxGeo({ w: ROOM_W, h: T, d: 0.1, x: c.x, y: T / 2, z: c.z + ROOM_D / 2 - 0.05, c: trim }));
            geo.paint.push(boxGeo({ w: 0.1, h: T, d: ROOM_D, x: c.x - ROOM_W / 2 + 0.05, y: T / 2, z: c.z, c: trim }));
            geo.paint.push(boxGeo({ w: 0.1, h: T, d: ROOM_D, x: c.x + ROOM_W / 2 - 0.05, y: T / 2, z: c.z, c: trim }));

            const paintMesh = new THREE.Mesh(mergeGeos(geo.paint), matPaint);
            paintMesh.receiveShadow = true;
            paintMesh.castShadow = true;
            group.add(paintMesh);
            const woodMesh = new THREE.Mesh(mergeGeos(geo.wood), matWood);
            woodMesh.castShadow = true;
            woodMesh.receiveShadow = true;
            group.add(woodMesh);
            const propMesh = new THREE.Mesh(mergeGeos(geo.props), matProp);
            propMesh.castShadow = true;
            propMesh.receiveShadow = true;
            group.add(propMesh);
            if (geo.glass.length) {
                const glassMesh = new THREE.Mesh(mergeGeos(geo.glass), matGlass);
                group.add(glassMesh);
            }
                    const ring = new THREE.Mesh(new THREE.RingGeometry(ROOM_W * 0.52, ROOM_W * 0.56, 4), new THREE.MeshBasicMaterial({ color: o.accent, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
            ring.rotation.x = -Math.PI / 2;
            ring.rotation.z = Math.PI / 4;
            ring.position.set(c.x, 0.03, c.z);
            ring.scale.set(1, 0.78, 1);
            ring.visible = false;
            group.add(ring);
            scene.add(group);
            rooms.set(o.id, { id: o.id, group, center: c, door: new THREE.Vector3(c.x, 0, c.z + ROOM_D / 2 + 0.4), desks: seats, ring, floorMesh });
        }

        function buildPerson(m: Member, index: number) {
            const office = dataRef.current.offices.find((o) => o.id === m.officeId);
            const built = personMesh(index, office ? office.accent : '#7A4A32');
            const group = built.group;
            const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), matBlob);
            blob.rotation.x = -Math.PI / 2;
            blob.position.y = 0.006;
            group.add(blob);
            const hit = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
            hit.visible = false;
            hit.position.y = 0.9;
            hit.userData.memberId = m.id;
            group.add(hit);
            pickables.push(hit);
            const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.4, 18), new THREE.MeshBasicMaterial({ color: '#7A4A32', transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.02;
            ring.visible = false;
            group.add(ring);
            scene.add(group);
            const pose = seatFor(m);
            group.position.set(pose.x, -0.34, pose.z);
            group.rotation.y = pose.facing;
            people.set(m.id, {
                id: m.id, group, officeId: m.officeId, seat: new THREE.Vector3(pose.x, 0, pose.z), facing: pose.facing,
                pos: new THREE.Vector3(pose.x, 0, pose.z), mode: 'seat', path: [], leg: 0, back: [],
                carrying: '', standUntil: 0, idleAt: performance.now() + 3000 + Math.random() * 9000, phase: Math.random() * 6,
                ring, body: built.body, armL: built.armL, armR: built.armR,
                thighL: built.thighL, thighR: built.thighR, shinL: built.shinL, shinR: built.shinR, walking: false,
            });
        }

        function seatFor(m: Member) {
            const room = rooms.get(m.officeId);
            if (!room) return { x: 0, z: 0, facing: Math.PI };
            const crew = dataRef.current.members.filter((x) => x.officeId === m.officeId);
            const slot = Math.max(0, Math.min(room.desks.length - 1, crew.findIndex((x) => x.id === m.id)));
            const d = room.desks[slot] ?? [room.center.x, room.center.z + 0.1, 0];
            return seatPose(d[0], d[1], d[2]);
        }

        function walkPath(from: THREE.Vector3, to: THREE.Vector3, fromRoom: RoomRt | undefined, toRoom: RoomRt | undefined) {
            const a = from.clone();
            const b = to.clone();
            if (!fromRoom || !toRoom || fromRoom.id === toRoom.id) return [a, b];
            const doorA = fromRoom.door.clone();
            const doorB = toRoom.door.clone();
            const corner = new THREE.Vector3(doorB.x, 0, doorA.z);
            return [a, doorA, corner, doorB, b];
        }

        const holderOf = (t: Task, status: string) => {
            const office = dataRef.current.offices.find((o) => o.id === t.officeId);
            const reviewOffice = dataRef.current.offices.find((o) => o.id === 'review');
            if (status === 'inbox') return '';
            if (status === 'doing') return t.memberId || (office ? office.ownerId : '');
            if (status === 'review') return reviewOffice ? reviewOffice.ownerId : '';
            return office ? office.ownerId : '';
        };

        function startTrip(walkerId: string, receiverId: string, title: string) {
            const walker = people.get(walkerId);
            const receiver = people.get(receiverId);
            if (!walker) return;
            if (walkerId === receiverId) {
                walker.standUntil = performance.now() + 2200;
                walker.carrying = title;
                return;
            }
            const fromRoom = rooms.get(walker.officeId);
            const toRoom = receiver ? rooms.get(receiver.officeId) : undefined;
            const startPos = walker.mode === 'seat' ? walker.seat.clone() : walker.pos.clone();
            const endPos = receiver ? receiver.seat.clone() : walker.seat.clone();
            const path = walkPath(startPos, endPos, fromRoom, toRoom);
            walker.path = path;
            walker.back = path.slice(0, -1).reverse().concat([walker.seat.clone()]);
            walker.leg = 1;
            walker.mode = 'walk';
            walker.carrying = title;
            walker.walking = true;
            trips.push({ personId: walkerId, receiver: receiverId, title });
            if (receiver) receiver.standUntil = performance.now() + 3200;
        }

        function sync(data: Data) {
            relayout(data.offices);
            data.offices.forEach((o) => { if (!rooms.has(o.id)) buildRoom(o); });
            [...rooms.keys()].forEach((id) => {
                if (!data.offices.some((o) => o.id === id)) {
                    const r = rooms.get(id)!;
                    scene.remove(r.group);
                    rooms.delete(id);
                }
            });
            data.members.forEach((m, i) => { if (!people.has(m.id)) buildPerson(m, i); });
            [...people.keys()].forEach((id) => {
                if (!data.members.some((m) => m.id === id)) {
                    const p = people.get(id)!;
                    scene.remove(p.group);
                    people.delete(id);
                }
            });
            people.forEach((p) => {
                const m = data.members.find((x) => x.id === p.id);
                if (!m) return;
                p.officeId = m.officeId;
                const pose = seatFor(m);
                p.seat.set(pose.x, 0, pose.z);
                p.facing = pose.facing;
                if (p.mode === 'seat') p.pos.copy(p.seat);
            });
            data.tasks.forEach((t) => {
                const prev = statusOf.get(t.id);
                if (prev === undefined) { statusOf.set(t.id, t.status); return; }
                if (prev !== t.status) {
                    statusOf.set(t.id, t.status);
                    const fromId = holderOf(t, prev);
                    const toId = holderOf(t, t.status);
                    if (toId) startTrip(fromId || toId, toId, t.title);
                }
            });
        }

        /* camera */
        const view = { dist: 18, polar: 0.5, azimuth: 0, target: new THREE.Vector3(0, 0.4, 0) };
        function applyCamera() {
            const w = host.clientWidth || 320;
            const h = host.clientHeight || 380;
            const aspect = Math.max(0.25, w / h);
            const halfH = Math.max(4, view.dist);
            camera.top = halfH;
            camera.bottom = -halfH;
            camera.right = halfH * aspect;
            camera.left = -halfH * aspect;
            camera.updateProjectionMatrix();
            const d = 120;
            const sp = Math.sin(view.polar);
            camera.position.set(
                view.target.x + d * sp * Math.sin(view.azimuth),
                view.target.y + d * Math.cos(view.polar),
                view.target.z + d * sp * Math.cos(view.azimuth),
            );
            camera.lookAt(view.target);
        }
        const fitCorners: THREE.Vector3[] = [];
        function fitDistance() {
            const cs = [...rooms.values()].map((r) => r.center);
            let minX = -8; let maxX = 8; let minZ = -6; let maxZ = 6;
            if (cs.length) {
                minX = Math.min(...cs.map((c) => c.x)) - ROOM_W / 2 - 0.7;
                maxX = Math.max(...cs.map((c) => c.x)) + ROOM_W / 2 + 0.7;
                minZ = Math.min(...cs.map((c) => c.z)) - ROOM_D / 2 - 0.7;
                maxZ = Math.max(...cs.map((c) => c.z)) + ROOM_D / 2 + 0.7;
            }
            fitCorners.length = 0;
            [0, 1.9].forEach((y) => {
                [minX, maxX].forEach((x) => {
                    [minZ, maxZ].forEach((z) => fitCorners.push(new THREE.Vector3(x, y, z)));
                });
            });
            const probe = new THREE.Vector3();
            const fits = (dist: number) => {
                view.dist = dist;
                applyCamera();
                camera.updateMatrixWorld();
                for (const c of fitCorners) {
                    probe.copy(c).project(camera);
                    if (probe.z > 1 || Math.abs(probe.x) > 0.99 || Math.abs(probe.y) > 0.84) return false;
                }
                return true;
            };
            let lo = 8; let hi = 150;
            if (!fits(hi)) return hi;
            for (let i = 0; i < 22; i += 1) {
                const mid = (lo + hi) / 2;
                if (fits(mid)) hi = mid; else lo = mid;
            }
            return hi;
        }
        function reset() {
            const centers = [...rooms.values()].map((r) => r.center);
            const cx = centers.length ? (Math.min(...centers.map((c) => c.x)) + Math.max(...centers.map((c) => c.x))) / 2 : 0;
            const cz = centers.length ? (Math.min(...centers.map((c) => c.z)) + Math.max(...centers.map((c) => c.z))) / 2 : 0;
            view.polar = 0.5;
            view.azimuth = 0;
            view.target.set(cx, 0.4, cz);
            view.dist = fitDistance();
            applyCamera();
        }
        function resize() {
            const w = host.clientWidth || 320;
            const h = host.clientHeight || 380;
            renderer.setSize(w, h, false);
            applyCamera();
        }
        resize();
        reset();

        let userMoved = false;
        const pointers = new Map<number, { x: number; y: number }>();
        let dragMoved = 0;
        let pinchStart = 0;
        let pinchDist = 0;
        let panStart: { x: number; y: number } | null = null;
        const el = renderer.domElement;

        const onDown = (e: PointerEvent) => {
            el.setPointerCapture?.(e.pointerId);
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            dragMoved = 0;
            if (pointers.size === 2) {
                const [a, b] = [...pointers.values()];
                pinchStart = Math.hypot(a.x - b.x, a.y - b.y);
                pinchDist = view.dist;
                panStart = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            }
        };
        const onMove = (e: PointerEvent) => {
            const prev = pointers.get(e.pointerId);
            if (!prev) return;
            const dx = e.clientX - prev.x;
            const dy = e.clientY - prev.y;
            pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            dragMoved += Math.abs(dx) + Math.abs(dy);
            userMoved = true;
            if (pointers.size === 1) {
                view.azimuth -= dx * 0.006;
                view.polar = Math.min(1.42, Math.max(0.22, view.polar - dy * 0.005));
                applyCamera();
            } else if (pointers.size === 2) {
                const [a, b] = [...pointers.values()];
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                if (pinchStart > 0) view.dist = Math.min(90, Math.max(9, pinchDist * (pinchStart / Math.max(1, d))));
                const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
                if (panStart) {
                    const k = view.dist * 0.0016;
                    const right = new THREE.Vector3(Math.cos(view.azimuth), 0, -Math.sin(view.azimuth));
                    const fwd = new THREE.Vector3(Math.sin(view.azimuth), 0, Math.cos(view.azimuth));
                    view.target.addScaledVector(right, -(mid.x - panStart.x) * k);
                    view.target.addScaledVector(fwd, (mid.y - panStart.y) * k);
                    panStart = mid;
                }
                applyCamera();
            }
        };
        const onUp = (e: PointerEvent) => {
            const wasSingle = pointers.size === 1;
            pointers.delete(e.pointerId);
            if (pointers.size === 0) { pinchStart = 0; panStart = null; }
            if (!wasSingle || dragMoved > 9) return;
            const rect = el.getBoundingClientRect();
            const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
            const ray = new THREE.Raycaster();
            ray.setFromCamera(ndc, camera);
            const hits = ray.intersectObjects(pickables, false);
            if (!hits.length) return;
            const hit = hits[0].object as any;
            if (hit.userData.memberId) onSelectMember(hit.userData.memberId);
            else if (hit.userData.officeId) onSelectOffice(hit.userData.officeId);
        };
        el.addEventListener('pointerdown', onDown);
        el.addEventListener('pointermove', onMove);
        el.addEventListener('pointerup', onUp);
        el.addEventListener('pointercancel', onUp);
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            userMoved = true;
            view.dist = Math.min(90, Math.max(9, view.dist * Math.exp(e.deltaY * 0.0012)));
            applyCamera();
        };
        el.addEventListener('wheel', onWheel, { passive: false });

        const labelEls = new Map<string, HTMLDivElement>();
        function labelEl(k: string, cls: string) {
            let node = labelEls.get(k);
            if (!node) {
                node = document.createElement('div');
                node.className = cls;
                overlay.appendChild(node);
                labelEls.set(k, node);
            }
            return node;
        }
        const proj = new THREE.Vector3();
        function place(node: HTMLElement, pos: THREE.Vector3) {
            proj.copy(pos).project(camera);
            if (proj.z > 1) { node.style.opacity = '0'; return; }
            const w = host.clientWidth;
            const h = host.clientHeight;
            const pad = node.classList.contains('ao3-lbl--room') ? 48 : 26;
            const x = Math.min(w - pad, Math.max(pad, (proj.x * 0.5 + 0.5) * w));
            const y = Math.min(h - pad, Math.max(pad, (-proj.y * 0.5 + 0.5) * h));
            node.style.opacity = '1';
            node.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }

        /* animation loop */
        let onScreen = true;
        const io = new IntersectionObserver((entries) => { onScreen = entries.some((e) => e.isIntersecting); }, { threshold: 0.01 });
        io.observe(host);
        let raf = 0;
        let last = performance.now();
        let frame = 0;
        let stateTick = 0;
        const tmp = new THREE.Vector3();

        function poseSeated(p: PersonRt, now: number) {
            p.group.position.y = -0.4;
            const sway = Math.sin(now * 0.0012 + p.phase) * 0.05;
            p.thighL.rotation.x = -1.42;
            p.thighR.rotation.x = -1.42;
            p.shinL.rotation.x = 1.36;
            p.shinR.rotation.x = 1.36;
            p.armL.rotation.x = -0.62 + sway;
            p.armR.rotation.x = -0.62 - sway;
            p.armL.rotation.z = 0.14;
            p.armR.rotation.z = -0.14;
        }
        function poseStanding(p: PersonRt, now: number) {
            p.group.position.y = 0;
            p.thighL.rotation.x = 0.02;
            p.thighR.rotation.x = -0.02;
            p.shinL.rotation.x = 0.02;
            p.shinR.rotation.x = 0.02;
            p.armL.rotation.x = Math.sin(now * 0.0016 + p.phase) * 0.08;
            p.armR.rotation.x = -Math.sin(now * 0.0016 + p.phase) * 0.08;
            p.armL.rotation.z = 0.1;
            p.armR.rotation.z = -0.1;
        }
        function poseWalking(p: PersonRt, now: number) {
            const ph = now * 0.011 + p.phase;
            const s = Math.sin(ph);
            p.group.position.y = 0.015 + Math.abs(s) * 0.025;
            p.thighL.rotation.x = s * 0.62;
            p.thighR.rotation.x = -s * 0.62;
            p.shinL.rotation.x = Math.max(0, -s) * 0.85;
            p.shinR.rotation.x = Math.max(0, s) * 0.85;
            p.armL.rotation.x = -s * 0.55;
            p.armR.rotation.x = s * 0.55;
            p.armL.rotation.z = 0.08;
            p.armR.rotation.z = -0.08;
        }

        function step(now: number) {
            raf = requestAnimationFrame(step);
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            if (document.hidden || !onScreen) return;
            frame += 1;

            people.forEach((p) => {
                const sel = selRef.current.member === p.id;
                p.ring.visible = sel || (!!p.carrying && p.mode === 'walk');
                (p.ring.material as any).color.set(sel ? '#7A4A32' : '#2E6E82');
                (p.ring.material as any).opacity = sel ? 0.9 : 0.55 + Math.sin(now * 0.006) * 0.25;

                if (p.mode === 'walk') {
                    const target = p.path[p.leg];
                    if (!target) { p.mode = 'seat'; p.carrying = ''; return; }
                    tmp.copy(target).sub(p.pos);
                    const dist = tmp.length();
                    const stepLen = SPEED * dt;
                    if (dist <= stepLen) {
                        p.pos.copy(target);
                        p.leg += 1;
                        if (p.leg >= p.path.length) {
                            p.mode = 'handoff';
                            p.standUntil = now + 900;
                            const trip = trips.find((t) => t.personId === p.id);
                            const rec = trip ? people.get(trip.receiver) : undefined;
                            if (rec) rec.standUntil = now + 2800;
                        }
                    } else {
                        p.pos.addScaledVector(tmp.normalize(), stepLen);
                        p.facing = Math.atan2(tmp.x, tmp.z);
                    }
                    p.group.position.set(p.pos.x, 0, p.pos.z);
                    p.group.rotation.y = p.facing;
                    p.group.rotation.z = 0;
                    poseWalking(p, now);
                } else if (p.mode === 'handoff') {
                    p.group.position.set(p.pos.x, 0, p.pos.z);
                    p.group.rotation.y = p.facing;
                    poseStanding(p, now);
                    if (now > p.standUntil) {
                        p.mode = 'walk';
                        p.path = p.back;
                        p.back = [];
                        p.leg = 1;
                        p.carrying = '';
                        const idx = trips.findIndex((t) => t.personId === p.id);
                        if (idx >= 0) trips.splice(idx, 1);
                    }
                } else {
                    const standing = now < p.standUntil;
                    p.group.position.set(p.seat.x, standing ? 0 : -0.4, p.seat.z);
                    p.group.rotation.y = p.facing + (standing ? Math.sin(now * 0.0014 + p.phase) * 0.4 : 0);
                    p.group.rotation.z = 0;
                    if (standing) poseStanding(p, now); else poseSeated(p, now);
                    if (now > p.idleAt && !p.carrying) {
                        p.standUntil = now + 1600 + Math.random() * 2400;
                        p.idleAt = now + 7000 + Math.random() * 12000;
                    }
                    p.pos.set(p.seat.x, 0, p.seat.z);
                }
            });

            if (frame % 2 === 0) {
                let nearId = '';
                let nearD = 1e9;
                rooms.forEach((r) => {
                    const dd = (r.center.x - view.target.x) ** 2 + (r.center.z - view.target.z) ** 2;
                    if (dd < nearD) { nearD = dd; nearId = r.id; }
                });
                const zoomedIn = view.dist < 9;
                rooms.forEach((r) => {
                    const o = dataRef.current.offices.find((x) => x.id === r.id);
                    if (!o) return;
                    const el2 = labelEl(`room:${r.id}`, 'ao3-lbl ao3-lbl--room');
                    const owner = dataRef.current.members.find((m) => m.id === o.ownerId);
                    const open = dataRef.current.tasks.filter((t) => t.officeId === o.id && t.status !== 'done').length;
                    const far = view.dist > 46;
                    const txt = far
                        ? `${o.name.replace('مكتب ', '')}`
                        : `${o.name.replace('مكتب ', '')}<b>${owner ? owner.name : 'من غير صاحب'}${open ? ` · ${open} مهمة` : ''}</b>`;
                    if (el2.dataset.txt !== txt) { el2.innerHTML = txt; el2.dataset.txt = txt; }
                    el2.dataset.far = far ? '1' : '0';
                    el2.style.setProperty('--ao3-accent', o.accent);
                    el2.classList.toggle('is-on', selRef.current.office === r.id);
                    el2.style.display = !zoomedIn || r.id === nearId || selRef.current.office === r.id ? 'block' : 'none';
                    const stagger = (o.x > 55 ? 0.95 : 0) + (o.y > 55 ? 0.45 : 0);
                    place(el2, tmp.set(r.center.x, 0.7 + stagger, r.center.z - ROOM_D / 2 + 1.25));
                    r.ring.visible = selRef.current.office === r.id;
                });
                people.forEach((p) => {
                    const m = dataRef.current.members.find((x) => x.id === p.id);
                    if (!m) return;
                    const el2 = labelEl(`p:${p.id}`, 'ao3-lbl ao3-lbl--person');
                    const idx = dataRef.current.members.indexOf(m) + 1;
                    const txt = `<i>${idx}</i><s>${m.name}</s><em>· ${m.title}</em>`;
                    if (el2.dataset.txt !== txt) { el2.innerHTML = txt; el2.dataset.txt = txt; }
                    const off = dataRef.current.offices.find((x) => x.id === m.officeId);
                    el2.style.setProperty('--ao3-accent', off ? off.accent : '#E0BE7C');
                    const show = selRef.current.member === p.id || !!p.carrying
                        || (view.dist < 11 && (m.officeId === selRef.current.office || m.officeId === nearId));
                    el2.style.display = show ? 'block' : 'none';
                    el2.classList.toggle('is-on', selRef.current.member === p.id);
                    if (show) place(el2, tmp.set(p.pos.x, 1.05, p.pos.z));
                });
            }

            stateTick += dt;
            if (stateTick > 0.5) {
                stateTick = 0;
                const next: Record<string, string> = {};
                people.forEach((p) => {
                    if (p.mode === 'walk') next[p.id] = p.carrying ? `ماشي يسلّم: ${p.carrying}` : 'ماشي';
                    else if (p.mode === 'handoff') next[p.id] = 'بيسلّم مهمة';
                    else if (performance.now() < p.standUntil) next[p.id] = 'واقف';
                    else {
                        const busy = dataRef.current.tasks.find((t) => t.memberId === p.id && t.status === 'doing');
                        next[p.id] = busy ? `شغال على: ${busy.title}` : 'قاعد في مكتبه';
                    }
                });
                setStates((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
                const carrier = [...people.values()].find((p) => p.carrying && p.mode === 'walk');
                const label = carrier ? `بيوصّل: ${carrier.carrying}` : '';
                setCarrierText((prev) => (prev === label ? prev : label));
            }

            applyCamera();
            renderer.render(scene, camera);
        }
        raf = requestAnimationFrame(step);

        const onResize = () => { resize(); if (!userMoved) reset(); else applyCamera(); };
        window.addEventListener('resize', onResize);

        const api = {
            sync,
            reset,
            handoff: (fromId: string, toId: string, title: string) => startTrip(fromId, toId, title),
            dispose: () => {
                cancelAnimationFrame(raf);
                io.disconnect();
                window.removeEventListener('resize', onResize);
                el.removeEventListener('pointerdown', onDown);
                el.removeEventListener('pointermove', onMove);
                el.removeEventListener('pointerup', onUp);
                el.removeEventListener('pointercancel', onUp);
                el.removeEventListener('wheel', onWheel);
                renderer.dispose();
                if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
                labelEls.forEach((n) => n.remove());
                labelEls.clear();
            },
        };
        apiRef.current = api;
        api.sync(dataRef.current);
        reset();
        (window as any).__athr3d = { api, view, people, rooms, camera, renderer, scene };

        return () => { api.dispose(); apiRef.current = null; };
    }, []);

    useEffect(() => { if (apiRef.current) apiRef.current.sync(data); }, [data]);
    useEffect(() => {
        if (showHint) {
            const t = setTimeout(() => setShowHint(false), 7000);
            return () => clearTimeout(t);
        }
        return undefined;
    }, [showHint]);
    useEffect(() => () => { if (flowTimer.current) clearInterval(flowTimer.current); }, []);

    const member = useMemo(() => data.members.find((m) => m.id === selectedMember), [data.members, selectedMember]);
    const memberOffice = useMemo(() => data.offices.find((o) => o.id === (member ? member.officeId : '')), [data.offices, member]);
    const memberTasks = useMemo(() => data.tasks.filter((t) => t.memberId === (member ? member.id : '')), [data.tasks, member]);

    const startFlow = () => {
        if (flowTimer.current) { clearInterval(flowTimer.current); flowTimer.current = null; }
        const task = data.tasks.find((t) => t.status === 'inbox') || data.tasks.find((t) => t.status === 'doing');
        if (!task) { setFlowing(''); return; }
        setFlowing(task.id);
        const office = data.offices.find((o) => o.id === task.officeId);
        if (task.trendById && office && office.ownerId && apiRef.current) apiRef.current.handoff(task.trendById, office.ownerId, task.title);
        let status = task.status;
        flowTimer.current = setInterval(() => {
            const next = STATUS_NEXT[status];
            if (!next) {
                clearInterval(flowTimer.current!);
                flowTimer.current = null;
                setFlowing('');
                return;
            }
            onMove(task.id, next);
            status = next;
        }, 6200);
    };

    return (
        <div className="ao3">
            <div className="ao3__stage" ref={hostRef}>
                <div className="ao3__overlay" ref={overlayRef} aria-hidden="true" />
                <div className="ao3__brand" aria-hidden="true"><span>أثر</span><small>مقر أثر · الدور الأول</small></div>
                {carrierText && <div className="ao3__carrier">{carrierText}</div>}
                <div className="ao3__bar">
                    <button type="button" className="ao3__btn" onClick={() => apiRef.current?.reset()}>رجّع الزاوية</button>
                    <button type="button" className={`ao3__btn ao3__btn--play${flowing ? ' is-on' : ''}`} onClick={startFlow}>
                        {flowing ? 'شغّل رحلة تانية' : 'شغّل رحلة طلب'}
                    </button>
                </div>
                {showHint && <div className="ao3__hint">اسحب تلف · بصباعين تقرّب</div>}
            </div>

            {member ? (
                <div className="ao3__person">
                    <div className="ao3__personHead">
                        <span className="ao3__dot" style={{ background: memberOffice ? memberOffice.accent : '#7A4A32' }} />
                        <div>
                            <strong>{member.name}</strong>
                            <span className="ao3__role">{member.title} · {memberOffice ? memberOffice.name : 'من غير مكتب'}{member.demo ? ' · افتراضي' : ''}</span>
                        </div>
                        <button type="button" className="ao3__x" onClick={() => onSelectMember('')} aria-label="اقفل">×</button>
                    </div>
                    <p className="ao3__duty">{member.duty}</p>
                    <p className="ao3__state">{states[member.id] || 'قاعد في مكتبه'}</p>
                    {memberTasks.length > 0 ? (
                        <ul className="ao3__tasks">
                            {memberTasks.map((t) => (
                                <li key={t.id}>
                                    <span>{t.title}</span>
                                    <em className={`ao3__chip ao3__chip--${t.status}`}>{STATUS_LABEL[t.status]}</em>
                                </li>
                            ))}
                        </ul>
                    ) : <p className="ao3__empty">مفيش مهام على اسمه دلوقتي.</p>}
                    <div className="ao3__personActions">
                        <button type="button" className="ao3__btn ao3__btn--ghost" onClick={() => onSelectOffice(member.officeId)}>افتح المكتب</button>
                    </div>
                </div>
            ) : (
                <p className="ao3__tip">دوس على أي شخص تشوف شغله ومكانه، أو على أي مكتب تفتح تفاصيله.</p>
            )}
        </div>
    );
}
