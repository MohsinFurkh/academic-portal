/* Optional enhancements. All lecture text, examples, diagrams and solutions are HTML. */
(() => {
  'use strict';
  const one = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  // Remember the last page opened, without inferring completion from a visit.
  if (one('.dm .notes #practice')) {
    const remember = () => {
      try {
        const root = new URL(document.documentElement.dataset.base, location.href);
        const relative = decodeURIComponent(location.pathname.slice(root.pathname.length));
        if (relative.startsWith('Discrete Mathematics/')) {
          localStorage.setItem('portal-last-CSEG2006', relative);
        }
      } catch (_) { /* Private browsing / unavailable storage. */ }
    };
    window.addEventListener('pageshow', remember);
  }
  const field = one('#find');
  if (field) {
    const normalize = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ');
    const groups = all('.group[id^="unit-"]').map(section => {
      const unit = section.querySelector('.unit-meta .label').textContent + ' ' + section.querySelector('h2').textContent;
      return {section, rows: Array.from(section.querySelectorAll('.entry'), row => ({
        row, text:normalize([unit,row.innerText,row.dataset.terms].join(' '))
      }))};
    });
    function filter() {
      const terms = normalize(field.value).trim().split(/\s+/);
      let count = 0;
      for (const {section,rows} of groups) {
        const before = count;
        for (const {row,text} of rows) {
          row.hidden = !terms.every(t => text.includes(t));
          if (!row.hidden) count++;
        }
        section.hidden = count === before;
      }
      one('.filter output').textContent = count === 0 ? 'No matches' : count + (count === 1 ? ' lecture' : ' lectures');
    }
    one('.filter').hidden = false;
    field.addEventListener('input',filter);
    all('.dm .toc__link').forEach(a => a.addEventListener('click', () => { field.value = ''; filter(); }));
    filter();
  }
  // Print the full reasoning, then restore the student's open/closed choices.
  let closed = [];
  window.addEventListener('beforeprint', () => {
    closed = all('.notes details:not([open])');
    closed.forEach(d => { d.open = true; });
  });
  window.addEventListener('afterprint', () => closed.forEach(d => { d.open = false; }));
  const lab = one('[data-lab]');
  if (!lab) return;
  const type = lab.dataset.lab, lecture = Number(lab.dataset.lecture);
  const make = (kind, parent, text, cls) => {
    const item = document.createElement(kind);
    if (text) item.textContent = text;
    if (cls) item.className = cls;
    parent.appendChild(item);
    return item;
  };
  const prompt = make('p',lab);
  const controls = make('div',lab,'','controls');
  const plot = make('div',lab);
  const result = make('output',lab);
  const button = (text, fn, parent = controls) => {
    const b = make('button',parent,text,'btn');
    b.type = 'button';
    b.addEventListener('click',fn);
    return b;
  };
  const input = (label,type,value,min,max,step=1) => {
    const element = make('input',make('label',controls,label));
    element.type = type;
    if (type === 'checkbox') element.checked = value;
    else Object.assign(element,{min,max,step,value,required:true});
    element.addEventListener('input',() => refresh());
    return element;
  };
  const fmt = n => Number(n.toFixed(3)).toString();
  const truth = p => p ? 'T' : 'F';
  const names = lecture === 38 ? 'abcd' : 'ABCDE';
  let refresh;
  if (type === 'truth' && lecture === 5) {
    prompt.textContent = 'Choose a row from Example 3. A checked variable represents 1.';
    const bits = ['x','y','z'].map((name,i)=>input(name,'checkbox',i===0));
    refresh = () => {
      const [x,y,z] = bits.map(b=>b.checked);
      const minterms = [x&&y&&!z, x&&!y&&!z, !x&&y&&!z];
      const maxterms = [!x||!y||!z, !x||y||!z, x||!y||!z, x||y||!z, x||y||z];
      result.textContent = [
        'Row '+[x,y,z].map(Number).join('')+'     (x + y)¬z = '+Number((x||y)&&!z),
        'Minterms in order   '+minterms.map(Number).join('  ')+'     OR = '+Number(minterms.some(Boolean)),
        'Maxterms in order   '+maxterms.map(Number).join('  ')+'     AND = '+Number(maxterms.every(Boolean))
      ].join('\n');
    };
  } else if (type === 'truth') {
    prompt.textContent = {
      2:'Toggle the disk condition p and the speed condition q. When do OR and XOR differ?',
      3:'Let p mean rain and q a home win. Compare the conditional with its converse.',
      4:'Test the equivalences on all four assignments of p and q.'
    }[lecture];
    const p = input('p','checkbox',true), q = input('q','checkbox',false);
    refresh = () => {
      const x=p.checked, y=q.checked;
      const rows = {
        2:['p ∧ q = '+truth(x&&y)+'     p ∨ q = '+truth(x||y)+'     p ⊕ q = '+truth(x!==y),
           '(p ∨ q) ∧ ¬(p ∧ q) = '+truth((x||y)&&!(x&&y))],
        3:['p → q = '+truth(!x||y)+'     q → p = '+truth(!y||x)+'     p ↔ q = '+truth(x===y),
           '¬p → ¬q = '+truth(x||!y)+'     ¬q → ¬p = '+truth(y||!x),
           '(p ∨ ¬q) → (p ∧ q) = '+truth(!(x||!y)||(x&&y))],
        4:['¬(p → q) = '+truth(!(!x||y))+'     p ∧ ¬q = '+truth(x&&!y),
           '¬(p ∨ (¬p ∧ q)) = '+truth(!(x||(!x&&y)))+'     ¬p ∧ ¬q = '+truth(!x&&!y)]
      };
      result.textContent = rows[lecture].join('\n');
    };
  } else if (type === 'relation') {
    prompt.textContent = (lecture===10?'Start with divisibility in Example 4. ':'Start with the matrix in Example 7. ')+
      'Toggle ordered pairs and predict which entries the transitive closure will add.';
    const grid = make('div',controls,'','grid');
    const n = lecture===10?4:3;
    grid.style.gridTemplateColumns='repeat('+n+',minmax(0,5rem))';
    const start = Array.from({length:n*n}, (_,i) => n===4
      ? (i%n+1)%(Math.floor(i/n)+1)===0 : '101010110'[i]==='1');
    let pairs = start.slice(), closure;
    const cells = pairs.map((_,i) => button((Math.floor(i/n)+1)+'→'+(i%n+1), () => {
      pairs[i] = !pairs[i]; refresh();
    },grid));
    button('Apply closure',() => { pairs = closure.slice(); refresh(); });
    button('Reset',() => { pairs = start.slice(); refresh(); });
    refresh = () => {
      closure = pairs.slice();
      for (let k=0;k<n;k++) for (let i=0;i<n;i++) for (let j=0;j<n;j++)
        if (closure[n*i+k] && closure[n*k+j]) closure[n*i+j]=true;
      const missing = [];
      cells.forEach((b,i) => {
        b.setAttribute('aria-pressed',pairs[i]);
        if (!pairs[i] && closure[i]) missing.push(b.textContent);
      });
      const rev = i => i%n*n + Math.floor(i/n);
      result.textContent = 'Reflexive '+truth(pairs.every((p,i) => i!==rev(i) || p))+
        ' · Symmetric '+truth(pairs.every((p,i) => p === pairs[rev(i)]))+
        ' · Antisymmetric '+truth(pairs.every((p,i) => i === rev(i) || !p || !pairs[rev(i)]))+
        ' · Transitive '+truth(!missing.length)+'\n'+(missing.length ? 'Add '+missing.join(', ')+' for transitive closure.' : 'No additional pairs are required for transitivity.');
    };
  } else if (type === 'euclid') {
    const inverse = lecture===16;
    const [first,second] = {14:[120,500],15:[252,198],16:[3,7]}[lecture];
    prompt.textContent = inverse?'Use Bézout coefficients to find an inverse of a modulo m.':'Compare successive remainders with the GCD and LCM.';
    const a = input('a','number',first,1,9999);
    const b = input(inverse?'m':'b','number',second,inverse?2:1,9999);
    const preset = (A,B) => button(A+' and '+B,()=>{a.value=A; b.value=B; refresh();});
    preset(first,second);
    if (inverse) preset(101,4620);
    else preset(662,414);
    refresh = () => {
      if (![a,b].every(x=>x.validity.valid)) { result.textContent='Use positive integers up to 9999.'+(inverse?' The modulus must exceed 1.':''); return; }
      const A=+a.value,B=+b.value, steps=[];
      let x=A,y=B,s=1,t=0,u=0,v=1;
      while (y) {
        const q=Math.floor(x/y);
        steps.push(x+' = '+q+' × '+y+' + '+x%y);
        [x,y]=[y,x%y]; [s,u]=[u,s-q*u]; [t,v]=[v,t-q*v];
      }
      steps.push('GCD = '+x+' = ('+s+') × '+A+' + ('+t+') × '+B);
      if (inverse) steps.push(x===1 ? 'Inverse of '+A+' modulo '+B+' is '+((s%B+B)%B)+'.' : 'There is no multiplicative inverse modulo '+B+'.');
      else steps.push('LCM = '+A+' × '+B+' / '+x+' = '+A*B/x);
      result.textContent=steps.join('\n');
    };
  } else if (type === 'count') {
    prompt.textContent={
      22:'Compare ordered and unordered selections. Start with three medals and eight runners.',
      24:'Choose n factors and select r of them to contribute y in the binomial expansion.',
      25:'For independent flips with probability of heads 2/3, find the probability of exactly r heads.'
    }[lecture];
    const [first,second]={22:[8,3],24:[4,2],25:[7,4]}[lecture];
    const n=input('n','number',first,0,15), r=input('r','number',second,0,15);
    refresh=()=>{
      const N=+n.value,R=+r.value;
      if (![n,r].every(i=>i.validity.valid) || R>N) { result.textContent='Use whole numbers with 0 ≤ r ≤ n ≤ 15.'; return; }
      let perm=1,divisor=1;
      for (let j=0;j<R;j++) { perm*=N-j; divisor*=j+1; }
      const count=perm/divisor;
      const explanation={
        22:'Ordered selections   '+perm,
        24:'Coefficient of x^'+(N-R)+' y^'+R+' in (x + y)^'+N,
        25:'Probability   '+(count*2**R)+' / '+3**N+' ≈ '+Number((count*2**R/3**N).toPrecision(5))
      };
      result.textContent='C('+N+', '+R+') = '+perm+' / '+divisor+' = '+count+'\n'+explanation[lecture];
    };
  } else if (type === 'color') {
    // Reuse the printed diagram and its edge labels from §10.8, Example 5.
    const svg=one('article svg[data-interactive]').cloneNode(true);
    plot.appendChild(svg);
    const lines=svg.querySelectorAll('line');
    const edges=Array.from(lines,line=>line.dataset.edge);
    prompt.textContent='Change each exam’s period from 1 through 4. Dashed edges join courses still in conflict.';
    const slots=Array(7).fill(1);
    const keys=slots.map((_,i)=>button('',()=>{slots[i]=slots[i]%4+1;refresh();}));
    button('Reset',()=>{slots.fill(1);refresh();});
    button('Show schedule',()=>{slots.splice(0,7,1,2,3,4,3,1,4);refresh();});
    refresh=()=>{
      keys.forEach((b,i)=>{b.textContent='Exam '+(i+1)+' · '+slots[i];});
      const bad=edges.filter(([a,b],i)=>{
        const conflict=slots[a-1]===slots[b-1];
        lines[i].setAttribute('stroke-dasharray',conflict?'6 5':'none');
        return conflict;
      });
      result.textContent=bad.length?'Conflicting pairs   '+bad.join(', '):'Valid timetable. Courses 1 through 4 require four different periods.';
    };
  } else if (type === 'graph' && lecture<39) {
    const svg=one('article svg[data-interactive]').cloneNode(true);
    plot.appendChild(svg);
    const vertices=Array.from(svg.querySelectorAll('text'),t=>t.textContent).join('');
    svg.setAttribute('aria-label','Graph with the selected edges on vertices '+[...vertices].join(', '));
    const lines=svg.querySelectorAll('line');
    const edges=Array.from(lines,line=>line.dataset.edge);
    const selected=new Set(edges);
    prompt.textContent={
      29:'Remove edges from graph G. Compare the degree sum with twice the edge count.',
      31:'Remove one edge of G₂, then two. Which deletions disconnect the graph?',
      32:'Remove an edge of G₁. Predict the endpoints of an Euler path before checking the odd degrees.'
    }[lecture];
    const keys=edges.map(e=>button(e,()=>{if(selected.has(e)) selected.delete(e); else selected.add(e);refresh();}));
    button('Reset',()=>{edges.forEach(e=>selected.add(e));refresh();});
    refresh=()=>{
      keys.forEach((b,i)=>{
        const present=selected.has(edges[i]);
        b.setAttribute('aria-pressed',present);
        lines[i].style.display=present?'':'none';
      });
      const adj=new Map([...vertices].map(v=>[v,[]]));
      for(const [a,b] of selected) {adj.get(a).push(b);adj.get(b).push(a);}
      const active=[...vertices].filter(v=>adj.get(v).length);
      const odd=active.filter(v=>adj.get(v).length%2);
      const seen=new Set();
      function visit(v) {
        if (seen.has(v)) return;
        seen.add(v);
        adj.get(v).forEach(visit);
      }
      if(active.length) visit(active[0]);
      const degrees=[...adj].map(([v,near])=>v+' = '+near.length).join(', ');
      let status=seen.size===vertices.length?'Connected':'Disconnected';
      if(lecture===32) {
        if (!active.length) status='No edges to traverse.';
        else if (seen.size<active.length) status='Edges occur in separate components.';
        else if (odd.length===0) status='Euler circuit possible.';
        else if (odd.length===2) status='Euler path endpoints   '+odd.join(' and ');
        else status='No Euler path. Odd vertices   '+odd.join(', ');
      }
      result.textContent='Degrees   '+degrees+'\nDegree sum = '+(2*selected.size)+' · Edges = '+selected.size+'\n'+status;
    };

  } else {
    // The editor and both network models use the same undirected edge list.
    function draw(points,edges,labels=[],conflicts=[]) {
      const ns='http://www.w3.org/2000/svg';
      const svg=document.createElementNS(ns,'svg');
      const small=points.length<=5;
      svg.setAttribute('viewBox','0 0 420 '+(small?200:300));
      svg.setAttribute('class',small?'network':'network dense');
      svg.setAttribute('role','img');
      svg.setAttribute('aria-label',small?'Edges '+(edges.map(([i,j])=>names[i]+names[j]).join(', ')||'none'):points.length+' vertices, '+edges.length+' edges');
      const shape=(tag,attrs,text)=>{
        const el=document.createElementNS(ns,tag);
        Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v));
        if (text) el.textContent=text;
        svg.appendChild(el);
      };
      edges.forEach(([i,j],idx)=>{
        shape('line',{x1:points[i][0],y1:points[i][1],x2:points[j][0],y2:points[j][1],'stroke-dasharray':conflicts.includes(idx)?'6 5':'none'});
      });
      points.forEach(([x,y],i)=>{
        shape('circle',{cx:x,cy:y,r:small?21:5});
        if (small) shape('text',{x,y},names[i]+(labels[i] || ''));
      });
      plot.replaceChildren(svg);
    }
    const pentagon=[[210,24],[380,84],[310,174],[110,174],[40,84]];
    function measure(n,edges) {
      const adj=Array.from({length:n},()=>new Set());
      for (const [a,b] of edges) { adj[a].add(b); adj[b].add(a); }
      if (lecture===38) {
        const reached=new Set([0]);
        for(const v of reached) adj[v].forEach(w=>reached.add(w));
        return 'Observed edges   '+edges.length+' of 6 · '+(reached.size===n?'Connected':'Disconnected');
      }
      const degrees=adj.map(set=>set.size);
      let pairs=0,total=0,diam=0,largest=0,C=0,triples=0,closed=0;
      for (let s=0;s<n;s++) {
        const dist=Array(n).fill(-1), queue=[s];
        dist[s]=0;
        for (let i=0;i<queue.length;i++) {
          const v=queue[i];
          for (const w of adj[v]) if (dist[w]<0) {
            dist[w]=dist[v]+1;
            queue.push(w);
            if (w>s) { pairs++; total+=dist[w]; diam=Math.max(diam,dist[w]); }
          }
        }
        largest=Math.max(largest,queue.length);
        const near=[...adj[s]],possible=near.length*(near.length-1)/2;
        let linked=0;
        near.forEach((v,i)=>{for(let j=0;j<i;j++) if(adj[v].has(near[j])) linked++;});
        if (possible) C+=linked/possible;
        triples+=possible;closed+=linked;
      }
      const possible=n*(n-1)/2;
      return [
        edges.length+(edges.length===1?' edge':' edges')+' · '+closed/3+(closed===3?' triangle':' triangles')+' · density '+fmt(edges.length/possible),
        n<=5?'Degrees A–E   '+degrees.join(', '):'Mean degree '+fmt(2*edges.length/n)+' · isolated vertices '+degrees.filter(d=>d===0).length,
        'Largest component '+largest+'/'+n+' · reachable pairs '+pairs+'/'+possible,
        'Mean reachable distance '+(pairs?fmt(total/pairs):'undefined')+' · diameter '+(largest===n?diam:'∞'),
        'Mean clustering '+fmt(C/n)+' · transitivity '+(triples?fmt(closed/triples):'undefined')
      ].join('\n');
    }
    if (type==='graph') {
      prompt.textContent='Toggle edges. Predict how removing CD changes the measurements. Clustering counts vertices of degree below two as zero.';
      const options=['AB','AC','AD','AE','BC','BD','BE','CD','CE','DE'];
      const init='AB AC BC CD DE';
      let selected=new Set(init.split(' '));
      const buttons=options.map(e=>button(e,()=>{if(selected.has(e)) selected.delete(e); else selected.add(e); refresh();}));
      button('Reset',()=>{selected=new Set(init.split(' '));refresh();});
      button('Cycle',()=>{selected=new Set(['AB','BC','CD','DE','AE']);refresh();});
      refresh=()=>{
        buttons.forEach((b,i)=>b.setAttribute('aria-pressed',selected.has(options[i])));
        const edges=Array.from(selected,e=>[names.indexOf(e[0]),names.indexOf(e[1])]);
        draw(pentagon,edges);
        result.textContent=measure(5,edges);
      };
    } else {
      const ring=type==='ring', n=ring?20:lecture===38?4:40;
      const points=n===4?[[105,27],[315,27],[315,173],[105,173]]:Array.from({length:n},(_,i)=>[210+136*Math.cos(i*2*Math.PI/n),150+136*Math.sin(i*2*Math.PI/n)]);
      prompt.textContent=ring?'Start with 20 vertices and degree 4. Vary β and compare with an independent-edge graph at p = 4/19. Repeat with a new sample.':'Each pair on '+n+' vertices has a fixed random threshold. Move p upward to add edges. A new sample redraws all thresholds.';
      const slider=input(ring?'Rewiring β':'Edge probability p','range',ring?0:n===4?0.5:0.03,0,1,0.005);
      let sample=1,baseline=false;
      button('New sample',()=>{sample++;refresh();});
      if (ring) button('Switch model',()=>{baseline=!baseline;slider.disabled=baseline;refresh();});
      refresh=()=>{
        // Seeded draws let a student retrace a sample by moving the slider back.
        let seed=(sample*2654435761)>>>0;
        const random=()=>{ seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296; };
        const edges=[],p=baseline?4/19:+slider.value;
        if (ring && !baseline) {
          const adj=Array.from({length:n},()=>new Set());
          for (let step=1;step<=2;step++) for(let i=0;i<n;i++) {
            const j=(i+step)%n;
            adj[i].add(j); adj[j].add(i); edges.push([i,j]);
          }
          for (const edge of edges) {
            const [i,j]=edge,trial=random(),pick=random();
            if (trial>=p) continue;
            const choices=points.map((_,k)=>k).filter(k=>k!==i && !adj[i].has(k));
            if (!choices.length) continue;
            const v=choices[Math.floor(pick*choices.length)];
            adj[i].delete(j); adj[j].delete(i);
            adj[i].add(v); adj[v].add(i); edge[1]=v;
          }
        } else {
          for (let i=0;i<n;i++) for(let j=i+1;j<n;j++) if (random()<p) edges.push([i,j]);
        }
        draw(points,edges);
        result.textContent=(ring && !baseline?'Watts–Strogatz · β = ':'Independent edges · p = ')+fmt(p)+' · sample '+sample+'\n'+measure(n,edges);
        if (lecture===38) result.textContent+='\nExpected edges   6 × '+fmt(p)+' = '+fmt(6*p);
      };
    }
  }
  refresh();
  lab.hidden=false;
})();
