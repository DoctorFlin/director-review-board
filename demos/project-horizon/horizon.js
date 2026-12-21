/* Original procedural art. All distances are in 1280 × 720 canvas units. */
(() => {
  const W = 1280, H = 720, TAU = Math.PI * 2;
  const canvas = document.querySelector('canvas');
  const g = canvas.getContext('2d', {alpha: false});
  const clamp = x => Math.max(0, Math.min(1, x));
  const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const mix = (a, b, x) => a + (b - a) * x;
  function rng(seed) {
    return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  }
  function layer(w, h, paint) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    paint(c.getContext('2d'));
    return c;
  }
  function fill(c, x, y, w, h, color) {
    c.fillStyle = color; c.fillRect(x, y, w, h);
  }
  function poly(c, points, color, stroke, width = 1) {
    c.beginPath();
    points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    if (color) { c.closePath(); c.fillStyle = color; c.fill(); }
    if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke(); }
  }
  function disc(c, x, y, r, color) {
    c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = color; c.fill();
  }
  function glow(c, x, y, r, stops, flatten = 1) {
    c.save(); c.translate(x, y); c.scale(1, flatten);
    const gradient = c.createRadialGradient(0, 0, 0, 0, 0, r);
    stops.forEach(([at, color]) => gradient.addColorStop(at, color));
    fill(c, -r, -r, 2 * r, 2 * r, gradient);
    c.restore();
  }
  function vertical(c, x, y, high, stops) {
    const gradient = c.createLinearGradient(x, y, x, y + high);
    stops.forEach(([at, color]) => gradient.addColorStop(at, color));
    return gradient;
  }

  const stars = layer(1510, 900, c => {
    const r = rng(8723);
    fill(c, 0, 0, 1510, 900, '#060917');
    c.save(); c.translate(900, 360); c.rotate(-0.34);
    glow(c, 0, 0, 720, [[0, '#294365'], [.38, '#1d254a'], [1, '#06091700']], .27);
    glow(c, -430, 48, 460, [[0, '#291e35'], [1, '#06091700']], .55);
    c.restore();
    for (let i = 0; i < 1750; i++) {
      const x = r() * 1510, y = r() * 900, b = r();
      const tint = i % 8 === 0 ? '255,200,152' : '172,216,255';
      if (b > .987) {
        glow(c, x, y, 12, [[0, `rgba(${tint},.4)`], [1, `rgba(${tint},0)`]]);
        poly(c, [[x - 5, y], [x + 5, y]], null, `rgba(${tint},.48)`);
      }
      disc(c, x, y, .22 + b ** 5 * 1.22, `rgba(${tint},${.12 + b ** 3 * .67})`);
    }
  });

  const planet = layer(880, 880, c => {
    const r = rng(171);
    glow(c, 440, 440, 433, [[0, '#ffad6500'], [.86, '#ffad6500'], [.925, '#eba05ea0'], [.96, '#d761412f'], [1, '#d7614100']]);
    c.save(); c.beginPath(); c.arc(440, 440, 401, 0, TAU); c.clip();
    fill(c, 0, 0, 880, 880, vertical(c, 0, 40, 801, [[0, '#a66461'], [.28, '#c88d6d'], [.55, '#8f554b'], [1, '#312345']]));
    c.translate(440, 440); c.rotate(-.24); c.translate(-440, -440);
    for (let i = 0; i < 2300; i++) {
      const x = r() * 1020 - 70, y = r() * 960 - 40, w = 10 + r() ** 2 * 530;
      const v = Math.sin(y / 36) + .55 * Math.sin(y / 12 + x / 220);
      c.strokeStyle = v + r() > .6 ? 'rgba(255,207,154,.13)' : 'rgba(69,31,66,.21)';
      c.lineWidth = .3 + r() * 3;
      c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + w * .26, y - 13, x + w * .78, y + 14, x + w, y + 3); c.stroke();
    }
    glow(c, 280, 252, 370, [[0, '#ffe8b43d'], [1, '#ffd2a000']], .64);
    c.restore();
    c.save(); c.beginPath(); c.arc(440, 440, 401, 0, TAU); c.clip();
    const shade = c.createLinearGradient(190, 190, 705, 633);
    [[0, '#ffd8994e'], [.36, '#fff0b20c'], [.60, '#11112552'], [.81, '#080a19e8'], [1, '#060819']].forEach(([a, b]) => shade.addColorStop(a, b));
    fill(c, 0, 0, 880, 880, shade); c.restore();
    c.beginPath(); c.arc(440, 440, 400, 3.12, 5.64); c.strokeStyle = '#ffdcbcb0'; c.lineWidth = 2; c.stroke();
  });

  function spacecraft(x, y, scale, bank, throttle, time, warmth = 0, gear = 0) {
    g.save(); g.translate(x, y); g.rotate(bank); g.scale(scale, scale);
    const flame = (throttle * (1 + .09 * Math.sin(time * 29)));
    for (const dy of [-17, 17]) {
      glow(g, -55, dy, 40 * flame, [[0, '#79eaffbb'], [.22, '#4589ff52'], [1, '#4589ff00']], .45);
      const plume = g.createLinearGradient(-37, 0, -123 * flame - 37, 0);
      plume.addColorStop(0, '#e5fdff'); plume.addColorStop(.16, '#7fe6ffcc'); plume.addColorStop(1, '#477bff00');
      poly(g, [[-37,dy-3],[-40-123*flame,dy],[-37,dy+3]], plume);
    }
    if (gear > 0) {
      for (const x of [-30, 22]) {
        poly(g, [[x,4],[x-4,7+gear*8],[x+1,7+gear*12]], null, '#91a5ac', 2.4);
        poly(g, [[x-5,7+gear*12],[x+6,7+gear*12]], null, '#d1dad3', 2);
      }
    }
    const metal = vertical(g, 0, -53, 108, [[0, warmth ? '#ffdbad' : '#c3e5ed'], [.44, '#718ca0'], [.56, '#445a75'], [1, '#141b36']]);
    poly(g, [[60,0],[32,-10],[-3,-14],[-44,-52],[-61,-49],[-45,-19],[-62,-11],[-62,11],[-45,19],[-61,49],[-44,52],[-3,14],[32,10]], metal, '#acc1cc', .85);
    poly(g, [[60,0],[13,-10],[-29,-9],[-49,-15],[-49,12],[-19,11],[22,7]], '#28354c');
    poly(g, [[43,-1],[20,-7],[4,-7],[-8,-2],[5,2],[25,2]], '#9cf4ff', '#dafcff', .65);
    poly(g, [[-56,-45],[-47,-42],[-12,-11],[-40,-22]], '#d0a16d');
    poly(g, [[-56,45],[-46,41],[-12,13],[-43,24]], '#6d4f53');
    poly(g, [[-54,-32],[-24,-13],[20,-9]], null, '#f4ddae', .7);
    poly(g, [[-51,32],[-22,13],[18,8]], null, '#9cb0d4', .7);
    for (const dy of [-17,17]) {
      poly(g, [[-61,dy-4],[-38,dy-4],[-24,dy],[-43,dy+4],[-61,dy+4]], '#2a3d56', '#8298a8', .5);
      fill(g,-62,dy-2,5,4,'#c4f5ff');
    }
    disc(g,-50,-42,1.5,'#f9d597'); disc(g,-50,42,1.5,'#ff644b');
    g.restore();
  }

  function orbital(t, v) {
    const p = t / 10, close = v === 2;
    g.drawImage(stars, -82 - 33 * p, -83 + 24 * p);
    const r = close ? 309 + 64 * p : 264 + 31 * p;
    const x = close ? 1007 - 80 * p : 970 - 31 * p;
    const y = close ? 426 + 37 * p : 391 + 19 * p;
    g.drawImage(planet, x-r, y-r, 2*r, 2*r);
    const sunX = x - r * .76, sunY = y - r * .57;
    glow(g, sunX, sunY, close ? 174 : 115, [[0,'#fff4c6f2'],[.08,'#ffc88ba4'],[.28,'#f084534a'],[1,'#ff754c00']]);
    glow(g, sunX, sunY, 225, [[0,'#ffdc9e9e'],[1,'#fd957700']], .018);
    disc(g, sunX, sunY, close ? 4 : 3, '#fff6d7');
    disc(g, 244 - 19 * p, 162 + p * 8, 14, '#303342');
    g.beginPath(); g.arc(244 - 19 * p, 162 + p * 8, 13.5, 3.4, 5.8); g.strokeStyle='#bbacaa'; g.stroke();
    if (close) {
      const px = mix(164, 681, ease(p));
      spacecraft(px, 537 - 169 * ease(p) + 14 * Math.sin(p * Math.PI), 1.30 + .36 * p, -.24 - .08 * Math.sin(p * Math.PI), .72, t, 1);
    } else {
      spacecraft(151 + 526 * p, 514 - 174 * p - 44 * Math.sin(p * Math.PI), .47 + .35 * p, -.31 + .10 * p, .49, t, 1);
    }
  }

  function rocks(seed) {
    const r = rng(seed);
    return Array.from({length: 54}, (_, i) => {
      const vertices = Array.from({length: 9}, (_, j) => {
        const a = j * TAU / 9, radius = .73 + r() * .32;
        return [Math.cos(a) * radius, Math.sin(a) * radius];
      });
      return {x: (r() - .5) * 1100, y: (r() - .5) * 670, z: r(), size: 6 + 76 * r() ** 2, spin: (r() - .5) * .8, angle: r() * TAU, vertices, i};
    });
  }
  const belt = rocks(1967);
  function rock(x, y, d, a, vertices, prominent, opacity = 1) {
    g.save(); g.translate(x, y); g.rotate(a); g.scale(d, d);
    g.globalAlpha = opacity;
    const center = [-.19, -.18];
    const colors = ['#5b6777','#7d9ba5','#9bb1b5','#59727e','#252e44','#343b4a','#141c2f','#273b50','#445665'];
    poly(g, vertices, '#192636', '#81a2ad', .008);
    vertices.forEach((v, i) => {
      const w = vertices[(i + 1) % vertices.length];
      poly(g, [center,v,w], colors[i], '#131f3266', .010);
      if (prominent && i % 2 === 0) {
        const a = [mix(center[0],v[0],.63), mix(center[1],v[1],.63)];
        const b = [mix(center[0],w[0],.38), mix(center[1],w[1],.38)];
        poly(g, [a,b,[a[0]*.82,a[1]+.12]], '#10182672');
      }
    });
    g.restore();
  }
  function crossing(t, v) {
    const p = t/10, calm = v === 2;
    g.drawImage(stars,-130+26*p,-72-25*p);
    g.drawImage(planet, 768 + 36*p, 61, 278, 278);
    glow(g, 580, 345, 540, [[0,'#4091a229'],[1,'#172b4000']], .47);
    const objects = belt.map(b => {
      const z = (b.z - p * (calm ? .64 : .83) + 1) % 1;
      const scale = 1 / (z * 2.4 + .28);
      const corridor = calm ? Math.sign(b.y) * 92 : 0;
      return [b,z,scale, 667 + b.x*scale - 70*p, 352+(b.y+corridor)*scale+24*Math.sin(TAU*p)];
    }).sort((a,b) => b[1]-a[1]);
    for (const [b,z,s,x,y] of objects) if (z >= .33)
      rock(x,y,b.size*s,b.angle+b.spin*t,b.vertices,false,ease((1-z)/.12));
    const dodge = Math.sin(TAU*(p-.09));
    spacecraft(251 + (calm ? 374 : 454)*p, 398 + (calm ? 32 : 94)*dodge,
      calm ? 1.03 : .96+.16*p, (calm ? .10 : .36)*Math.cos(TAU*(p-.09)), calm ? .72 : 1, t);
    for (const [b,z,s,x,y] of objects) if (z < .33)
      rock(x,y,b.size*s,b.angle+b.spin*t,b.vertices,true,ease(z/.11));
    const fly = ease((p - .27) / .48);
    const edge = calm ? 613 + 186 * fly : 620 - 495 * fly;
    rock(calm ? 1180+256*fly : 1070-1010*fly,edge,75+190*fly,-.7+fly, belt[0].vertices,true);
    rock(111-380*p,185-245*p,74+174*p,.3-t*.13,belt[3].vertices,true);
  }

  function ridge(edge, amplitude, seed, drift) {
    const r = rng(seed);
    const pts = Array.from({length: 77}, (_,i) => {
      const x = i*20 - 120;
      const h = amplitude * (.42*Math.sin(i*.25+seed)+.38*Math.sin(i*.101)+.1*Math.sin(i*1.1)+.2*r());
      return [x+drift,edge+h];
    });
    return pts;
  }
  function arrival(t, v) {
    const p=t/10, warm=v===2;
    fill(g,0,0,W,H,vertical(g,0,0,H,[[0,warm?'#1d2346':'#101932'],[.43,warm?'#935772':'#574c83'],[.62,warm?'#efaf8b':'#9b78a4'],[1,'#3c324f']]));
    const sunX=warm?1006:938, sunY=warm?265:220;
    glow(g,sunX,sunY,345,[[0,warm?'#ffd19fa0':'#dfa7f47d'],[1,'#fed8f700']], .61);
    disc(g,sunX,sunY,warm?45:33,warm?'#ffe3bd':'#f4d6f1');
    const strips = rng(118);
    for(let i=0;i<23;i++){
      const x=strips()*1300, y=163+strips()*248;
      glow(g,x+8*p,y,70+strips()*220,[[0,warm?'#ffcab213':'#cec1fa17'],[1,'#eeeaff00']],.045);
    }
    for(let i=0;i<5;i++){
      const y=347+i*39, drift=-10*p*i;
      const pts=ridge(y,68+i*13,78+i*17,drift);
      const c=vertical(g,0,y-80,260,[[0,['#a282a0','#7c6588','#554865','#37374f','#292b3c'][i]],[1,'#181b2b']]);
      poly(g,[...pts,[1440,H],[-260,H]],c);
      for(let j=1;j<pts.length;j+=2){
        const [x,h]=pts[j], [nx,nh]=pts[j+1];
        poly(g,[[x,h],[nx,nh],[nx+26,h+43+i*8]],i%2?'#b591a016':'#efb3a01c');
      }
    }
    poly(g,[[0,565],[303,516],[667,483],[1280,511],[1280,720],[0,720]],'#222436');
    const field=rng(523);
    for(let i=0;i<162;i++){
      const y=506+field()*214,x=field()*1320,w=4+field()*74;
      poly(g,[[x,y],[x+w,y-2],[x+w*.53,y+3]],i%4===0?'#837c9638':'#53506852');
    }
    const xp=792, yp=554;
    for (const side of [-1, 1]) {
      poly(g,[[xp+side*91,yp+22],[xp+side*218,720]],null,'#a795773c');
      for (let i=1; i<9; i++) {
        const t = (i/9)**1.6, x=xp+side*mix(95,213,t), y=mix(yp+24,720,t);
        glow(g,x,y,8+t*10,[[0,'#ffd9949d'],[1,'#ffd99400']],.36);
        disc(g,x,y,1+t,'#ddc9a0');
      }
    }
    g.save();g.translate(xp,yp);g.scale(1,.29);
    disc(g,0,19,170,'#17182a');disc(g,0,0,166,'#414557');disc(g,0,0,149,'#292e43');
    for(const r of [159,144,104]){g.beginPath();g.arc(0,0,r,0,TAU);g.lineWidth=2;g.strokeStyle=r===144?'#b8c2bb':'#687b91';g.stroke();}
    for(let i=0;i<20;i++){const a=i*TAU/20;disc(g,151*Math.cos(a),151*Math.sin(a),2.4,i%5===0?'#ffe4a4':'#7ce6ea');}
    poly(g,[[-21,-28],[-21,26],[20,26],[20,-28]],null,'#b5a58b',4);
    g.restore();
    const land = warm ? 6.2 : 8.25, q=ease(t/land);
    const x = mix(warm?221:143,xp,q), y = mix(warm?252:301,yp-19,q);
    glow(g,x,yp,85*q+2,[[0,'#000614b7'],[1,'#00061400']],.28);
    const dust=rng(231);
    for(let i=0;i<70;i++) {
      const s=dust(), dy=dust(), dir=dust()>.5?1:-1, onset=land-1.6+s*1.85;
      const age=t-onset;
      if(age<=0||age>3.2)continue;
      const fade=Math.sin(Math.PI*age/3.2), px=xp+dir*(14+age*(29+53*s)), py=yp+dy*28-age*(13+9*s);
      glow(g,px,py,8+age*(11+dy*14),[[0,warm?`rgba(234,170,135,${.24*fade})`:`rgba(189,180,224,${.21*fade})`],[1,'#d8c2d100']],.48);
    }
    spacecraft(x,y,1.05+.19*q,-.12*(1-q),mix(.88,.19,q),t,warm,ease((t-land+2.1)/1.4));
  }

  window.horizonFrame = (scene, version, time) => {
    [orbital,crossing,arrival][scene-1](time,version);
    const v = g.createRadialGradient(640,353,330,640,353,750);
    v.addColorStop(0,'#00000000');v.addColorStop(1,'#01050d82');fill(g,0,0,W,H,v);
    const alpha = ease(time/.55) * ease((10-time)/.55);
    fill(g,0,0,W,H,`rgba(3,6,13,${1-alpha})`);
    fill(g,0,0,W,25,'#03060c');fill(g,0,H-25,W,25,'#03060c');
  };
})();
