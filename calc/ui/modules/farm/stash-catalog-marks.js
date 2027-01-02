// Captures and cursor coordinates are physical PoE client pixels. The canvas
// keeps this same coordinate system, even when Windows scales the window.
export function positions(state, list, evaluate) {
  const {board, session, markAfter = 0} = state;
  if (!state.open || !state.markers || !board) return [];
  const [x,y,dx,dy,n] = board.grid;
  const cutoff = Math.max(markAfter,board.floor);
  const byId = new Map(list.filter(e => e.session === session && e.seq > cutoff).map(e=>[e.seq,e]));
  const occupied = new Set(), cells = [];
  // Re-reading a slot refreshes its marker. Never pile ticks on top of a relic.
  for (let i=board.marks.length-1; i>=0; i--) {
    const [id,...bounds] = board.marks[i];
    const entry = byId.get(id);
    if (!entry) continue;
    const [col,row,w,h] = entry.slot?.[0] === board.floor && entry.slot[1] === n ?
      entry.slot.slice(2) : bounds;
    if (col<0 || row<0 || col+w>n || row+h>n) continue;
    const slots = [];
    for (let j=row;j<row+h;j++) for (let k=col;k<col+w;k++) slots.push(j*n+k);
    if (slots.some(s=>occupied.has(s))) continue;
    slots.forEach(s=>occupied.add(s));
    const e = evaluate(entry);
    cells.push({id, col, row, x:x+col*dx, y:y+row*dy, w:w*dx, h:h*dy,
      level:e.review ? 'review' : e.value.priority, verified:!e.visual});
  }
  return cells;
}

// positions() returns disjoint footprints. Cut them out of one translucent
// rectangle so adjacent cells share an edge even at fractional UI scales.
function shadeUnread(ctx, grid, cells) {
  const [x,y,dx,dy,n] = grid;
  const rect = (left,top,w,h) => ctx.rect(Math.round(left),Math.round(top),
    Math.round(left+w)-Math.round(left),Math.round(top+h)-Math.round(top));
  ctx.beginPath();
  rect(x,y,dx*n,dy*n);
  for (const box of cells) rect(box.x,box.y,box.w,box.h);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fill('evenodd');
}

const colors = {high:'#83f19a', check:'#ffd46a', low:'#93c7e7', review:'#ffa369'};
function draw(ctx, area, current) {
  const {x,y,w,h,level,verified} = area;
  const ink = colors[level];
  const edge = Math.max(1.5,Math.min(w,h)*.052);
  const r = Math.min(9,Math.max(5,Math.min(w,h)*.18));
  const off = edge*.86;
  ctx.lineJoin = ctx.lineCap = 'round';
  if (current || level === 'high') {
    ctx.strokeStyle = '#090805dc';
    ctx.lineWidth = edge + 1.6;
    ctx.strokeRect(x+off,y+off,w-2*off,h-2*off);
    ctx.strokeStyle = current ? '#ffe6a6' : ink;
    ctx.lineWidth = edge;
    ctx.strokeRect(x+off,y+off,w-2*off,h-2*off);
  }
  // A small corner check leaves the artwork and central highlight visible.
  ctx.save();
  ctx.translate(x+w-r-1,y+r+1);
  ctx.scale(r,r);
  ctx.beginPath();
  ctx.arc(0,0,.98,0,Math.PI*2);
  ctx.fillStyle = '#070a0ef7';
  ctx.fill();
  ctx.lineWidth = .14;
  ctx.strokeStyle = verified ? '#ffebc1' : '#382e22';
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = .28;
  ctx.beginPath();
  if (level === 'review') {
    ctx.moveTo(0,-.54); ctx.lineTo(0,.03);
    ctx.moveTo(0,.48); ctx.lineTo(0,.5);
  } else {
    ctx.moveTo(-.54,0); ctx.lineTo(-.16,.40); ctx.lineTo(.56,-.43);
  }
  ctx.stroke();
  ctx.restore();
}

export function painter(canvas, legend) {
  let previous = '', recentId, until = 0;
  return (state,list,evaluate) => {
    const latest = list.at(-1);
    const now = performance.now();
    if (latest && latest.seq !== recentId) {
      if (recentId != null || state.seq === 1) until = now+1600;
      recentId = latest.seq;
    }
    if (!state.markers || !state.open || !state.rect) {
      canvas.hidden = true;
      legend.hidden = true;
      previous = '';
      return;
    }
    const [,,width,height] = state.rect;
    const board = state.board;
    const fallback = !board && latest?.pos && latest.seq > state.markAfter && now < until;
    // On resume the server has a full board, but the catalog arrives in pages.
    const signature = JSON.stringify([width,height,state.session,state.seq,latest?.seq,state.more,state.markAfter,board?.grid,
      board?.marks.length,board?.marks.at(-1),board?.floor,!!fallback]);
    if (previous === signature) return;
    previous = signature;
    canvas.hidden = false;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,width,height);
    const cells = positions(state,list,evaluate);
    if (cells.length && !state.more) shadeUnread(ctx, board.grid, cells);
    for (const box of cells) draw(ctx, box, box.id === cells[0].id);
    if (fallback) {
      const size = Math.max(22,height/42);
      const [x,y] = latest.pos;
      const e = evaluate(latest);
      draw(ctx,{x:x-size/2,y:y-size/2,w:size,h:size,level:e.review?'review':e.value.priority,verified:!e.visual},true);
    }
    legend.hidden = !cells.length;
    if (cells.length) {
      const last = cells[0];
      legend.textContent = cells.length + (cells.length === 1 ? ' marca' : ' marcas') +
        '  ·  Última na linha ' + (last.row+1) + ', coluna ' + (last.col+1);
    }
  };
}
