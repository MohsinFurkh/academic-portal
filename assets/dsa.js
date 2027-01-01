/* Traces remain readable as ordered lists when scripts are disabled. All models
   operate on small, local inputs. Student input is never evaluated as code. */
(() => {
  "use strict";
  const one = (q, parent = document) => parent.querySelector(q);
  const all = (q, parent = document) => [...parent.querySelectorAll(q)];
  function el(parent, name, value, cls) {
    const node = document.createElement(name);
    if (cls) node.className = cls;
    if (value != null) node.textContent = value;
    parent.append(node);
    return node;
  }
  function button(parent, name, run, action) {
    const b = el(parent,"button",name,"btn");
    b.type = "button";
    b.addEventListener("click",run);
    if (action) b.dataset.action = action;
    return b;
  }
  const filter = one("#find");
  if (filter) {
    const normalize = s => s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const sections = all(".group:has(.entry)").map(section => {
      const group = one("h2",section).textContent + " " + one(".label",section).textContent;
      return [section,all(".entry",section).map(row => {
        const n = Number(one(".entry__no",row).textContent);
        return [row,normalize([group,section.id === "labs" ? "lab" : "lecture",n,row.textContent,row.dataset.terms].join(" "))];
      })];
    });
    function apply() {
      const words = normalize(filter.value).split(" ");
      let matches = 0;
      for (const [section, rows] of sections) {
        const start = matches;
        for (const [row, text] of rows) {
          row.hidden = !words.every(word=>text.includes(word));
          if (!row.hidden) matches++;
        }
        section.hidden = start === matches;
      }
      one(".filter output").textContent = matches + (matches === 1 ? " result" : " results");
      one("#empty").hidden = matches !== 0;
    }
    function clear() { filter.value = ""; apply(); }
    filter.addEventListener("input",apply);
    one("#empty button").onclick = () => { clear(); filter.focus(); };
    all('.dsa a[href^="#"]').forEach(a=>a.addEventListener("click",clear));
    window.addEventListener("pageshow",apply);
    one(".filter").hidden = false;
    apply();
    return;
  }

  function player(parent, draw) {
    const bar = el(parent,"div",null,"controls playback");
    const progress = el(bar,"input");
    progress.type = "range";
    progress.min = 0;
    progress.setAttribute("aria-label","Select a step");
    const status = el(bar,"span","","position");
    let i = 0, size = 1, timer;
    function stop() { clearInterval(timer); timer = null; play.textContent = "Play"; }
    function go(next) {
      i = Math.max(0,Math.min(size-1,next));
      if (i === size-1) stop();
      progress.value = i;
      progress.setAttribute("aria-valuetext","Step " + (i+1) + " of " + size);
      prev.disabled = i === 0;
      forward.disabled = i === size-1;
      play.disabled = size < 2;
      status.textContent = (i+1) + " / " + size;
      draw(i);
    }
    progress.oninput = () => { stop(); go(Number(progress.value)); };
    const prev = button(bar,"Back",()=>{stop();go(i-1);},"prev");
    const forward = button(bar,"Next",()=>{stop();go(i+1);},"next");
    const play = button(bar,"Play",()=>{
      if (timer) return stop();
      if (i === size-1) go(0);
      play.textContent = "Pause";
      timer = setInterval(()=>go(i+1),parent.classList.contains("trace") ? 3600 : 1350);
    },"play");
    button(bar,"Reset",()=>{stop();go(0);},"reset");
    document.addEventListener("visibilitychange",()=>{ if (document.hidden) stop(); });
    window.addEventListener("beforeprint",stop);
    return count => { stop(); size = count; progress.max = Math.max(0,size-1); go(0); };
  }
  const trace = one(".trace");
  if (trace) {
    const frames = all("li",trace);
    one("ol",trace).setAttribute("aria-live","polite");
    const set = player(trace,i=>frames.forEach((frame,j)=>{ frame.hidden = i !== j; }));
    set(frames.length);
  }
  let closed = [];
  window.addEventListener("beforeprint",()=>{
    closed = all(".notes details:not([open])");
    closed.forEach(d=>d.open=true);
  });
  window.addEventListener("afterprint",()=>closed.forEach(d=>d.open=false));

  const reference = one("#reference details");
  if (reference) {
    const source = one("pre code",reference);
    const file = location.pathname.split("/").pop().toLowerCase().replace(/\.html$/, ".c");
    const link = document.createElement("a");
    link.className = "btn";
    link.textContent = "Download " + file;
    link.download = file;
    link.href = "data:text/plain;charset=utf-8," + encodeURIComponent(source.textContent + "\n");
    source.parentElement.before(link);
  }
  const lab = one(".sandbox");
  if (!lab) return;
  const n = Number(lab.dataset.model);
  const prompt = el(lab,"p");
  const inputs = el(lab,"div",null,"controls");
  const plot = el(lab,"div",null,"plot");
  const output = el(lab,"output");
  output.setAttribute("aria-live","polite");
  function field(label, value, options, max = 99) {
    const wrap = el(inputs,"label",label);
    const select = Array.isArray(options);
    const input = el(wrap,select ? "select" : "input");
    if (select) for (const s of options) el(input,"option",s);
    else if (typeof value === "number") {
      Object.assign(input,{type:"number",min:options,max,required:true});
    } else { input.maxLength = 60; input.autocomplete = "off"; }
    input.value = value;
    return input;
  }
  function num(input) {
    if (!input.checkValidity()) throw Error("Enter a whole number from " + input.min + " to " + input.max + ".");
    return input.valueAsNumber;
  }
  function numbers(input, limit=10) {
    const parts = input.value.trim().split(/[\s,]+/);
    if (parts.length > limit || !parts.every(s=>/^\d{1,2}$/.test(s))) {
      throw Error("Enter 1 to " + limit + " whole numbers from 0 to 99, separated by spaces or commas.");
    }
    return parts.map(Number);
  }
  function safe(fn) {
    return () => {
      try { fn(); }
      catch (err) {
        const play = one('[data-action="play"]',lab);
        if (play?.textContent === "Pause") play.click();
        output.textContent = err.message;
        if (!(err instanceof Error) || !err.message.startsWith("Enter ")) throw err;
      }
    };
  }
  const act = (name,fn) => button(inputs,name,safe(fn));
  function row(values, hot=[], captions=[], cls="") {
    const line = el(plot,"div",null,"cells " + cls);
    values.forEach((v,i)=>{
      const c = el(line,"span",v,"cell" + (hot.includes(i) ? " hot" : ""));
      if (captions[i] != null) el(c,"small",captions[i]);
    });
    return line;
  }
  const indices = a => a.map((_,i)=>i);
  function show(message) { plot.replaceChildren(); output.textContent = message; }
  function controls(fn) {
    const update = safe(fn);
    inputs.addEventListener("change",update);
    update();
  }
  function bars(values, hot, names) {
    const chart = el(plot,"div",null,"columns");
    const max = Math.max(...values,1);
    values.forEach((v,i)=>{
      const b = el(chart,"div",null,hot.includes(i)?"column hot":"column");
      el(b,"span",v);
      el(b,"i").style.height = (v/max*95+3)+"px";
      el(b,"small",names?.[i] ?? i);
    });
  }

  function arrays() {
    if (n === 7) {
      prompt.textContent = "Select a cell in a row-major C matrix. The first byte is at address 1000.";
      const r=field("Row",1,0,2), c=field("Column",2,0,3), width=field("Bytes per element","4",["1","2","4","8"]);
      controls(()=>{
        const i=num(r)*4+num(c), w=Number(width.value);
        show("Offset = ("+num(r)+" × 4 + "+num(c)+") × "+w+" = "+i*w+" bytes. Address = "+(1000+i*w)+".");
        for(let j=0;j<3;j++)row([0,1,2,3].map(k=>1000+w*(4*j+k)),j===num(r)?[num(c)]:[],[0,1,2,3].map(k=>"["+j+"]["+k+"]"),"matrix");
      });
      return;
    }
    prompt.textContent = "Change a packed array of capacity eight. Count the values moved by an update or inspected by a search.";
    let a;
    const value=field("Value",8,0), index=field("Index",1,0,7);
    function display(msg,hot=[]) {
      show(msg);
      const slots=Array.from({length:8},(_,i)=>a[i]??"·");
      row(slots,hot,indices(slots));
    }
    const reset=()=>{a=[4,8,15,16,23];display("Length 5. The dots mark unused cells.");};
    act("Insert",()=>{
      const i=num(index), v=num(value);
      if (a.length===8 || i>a.length) return display("No change. Check capacity and choose a position up to the current length.");
      const moved=a.length-i;
      a.splice(i,0,v); display("Shifted "+moved+" values right. Length "+a.length+".",[i]);
    });
    act("Delete",()=>{
      const i=num(index);
      if(i>=a.length)return display("No value stored at this index.");
      const [v]=a.splice(i,1);display("Removed "+v+" and shifted "+(a.length-i)+" values left.",i<a.length?[i]:[]);
    });
    act("Find",()=>{
      const i=a.indexOf(num(value));
      display(i<0 ? "Absent after "+a.length+" comparisons." : "First match at index "+i+" after "+(i+1)+" comparisons.",[i]);
    });
    act("Reset",reset);reset();
  }
  function memory() {
    prompt.textContent="In this simplified heap each object owns one slot. Drop a root, collect unreachable objects, then slide live objects together. C requires explicit ownership and cleanup.";
    let heap, roots;
    const target=field("Object","B",["A","B","C","D","E"]);
    function draw(msg) {
      show(msg+" Reachable objects: "+([...roots].join(", ")||"none")+".");
      row(heap.map(k=>k||"·"),indices(heap).filter(i=>heap[i]&&!roots.has(heap[i])),indices(heap));
    }
    const reset=()=>{heap=["A","B","C","D","E",null];roots=new Set(heap.slice(0,5));draw("Each object has one independent root.");};
    act("Drop root",()=>{roots.delete(target.value);draw("Highlighted objects are unreachable.");});
    act("Collect",()=>{heap=heap.map(k=>roots.has(k)?k:null);draw("Reclaimed unreachable slots.");});
    act("Compact",()=>{
      if(heap.some(k=>k&&!roots.has(k)))return draw("Collect unreachable objects first.");
      const live=heap.filter(Boolean);heap=live.concat(Array(6-live.length).fill(null));
      draw("References now point to the relocated objects.");
    });
    act("Reset",reset);reset();
  }
  function costs() {
    if (n===4) {
      prompt.textContent="Compare the descending calls and returning values of factorial. The base case is 0! = 1.";
      const size=field("Argument",4,0,7);
      let steps;
      const set=player(lab,i=>{const [stack,msg]=steps[i];show(msg);row(stack,[stack.length-1]);});
      controls(()=>{
        const v=num(size), stack=[];steps=[];
        for(let i=v;i>=0;i--){stack.push(i+"!");steps.push([[...stack],"Call factorial("+i+"). Depth "+stack.length+"."]);}
        let p=1;
        for(let i=0;i<=v;i++){p*=i||1;stack.pop();steps.push([[...stack,"→ "+p],"Return "+i+"! = "+p+". "+stack.length+" calls remain."]);}
        set(steps.length);
      });
    } else if(n===5) {
      prompt.textContent="Double the input size and compare operation counts. Logarithms are rounded up to whole steps.";
      const size=field("Input n",8,2,64);
      controls(()=>{const v=num(size), log=Math.ceil(Math.log2(v)); show("At n = "+v+", a quadratic pass does "+v+" times as much work as a linear pass.");
        bars([1,log,v,v*log,v*v],[4],["1","log₂ n","n","n log₂ n","n²"]);});
    } else {
      prompt.textContent="Append to an empty dynamic array of capacity one. Doubling copies all occupied cells before writing the new value.";
      let size,cap,cost;
      const draw=m=>{show(m+" Total writes "+cost+". Average "+(size?(cost/size).toFixed(2):"0")+" per append.");
        row(Array.from({length:cap},(_,i)=>i<size?i+1:"·"),[size-1]);};
      const reset=()=>{size=cost=0;cap=1;draw("Capacity 1.");};
      act("Append",()=>{if(size>=32)return draw("Reset to start again.");
        const copied=size===cap?size:0;if(copied)cap*=2;size++;cost+=copied+1;draw("Copied "+copied+" and wrote one. Capacity "+cap+".");});
      act("Reset",reset);reset();
    }
  }
  function records() {
    prompt.textContent="Compare a struct and a union under a sample ABI. Each member aligns to its size and both types round their total size to the largest alignment.";
    const a=field("First field","1",["1","2","4","8"]),b=field("Second field","4",["1","2","4","8"]);
    controls(()=>{
      const x=+a.value,y=+b.value,align=Math.max(x,y),offset=Math.ceil(x/y)*y,size=Math.ceil((offset+y)/align)*align;
      show("Struct: "+size+" bytes, including "+(size-x-y)+" padding. Union: "+align+" bytes shared. Use sizeof and offsetof for your implementation.");
      el(plot,"strong","Struct · distinct members");row(Array.from({length:size},(_,i)=>i<x?"A":i>=offset&&i<offset+y?"B":"·"),[offset]);
      el(plot,"strong","Union · same starting address");row(Array.from({length:align},(_,i)=>i<Math.min(x,y)?"A/B":i<x?"A":"B"),[0]);
    });
  }
  function linked() {
    prompt.textContent="Follow the current link, insert a new node or unlink a successor. The small labels identify nodes even when their values match.";
    const type=field("Links",n===16?"Doubly":n===17?"Circular":"Singly",["Singly","Doubly","Circular"]);
    const value=field("Value",9,0);
    let a,i,serial;
    const draw=message=>{
      const circle=type.value==="Circular";
      show(message+" Current node "+a[i].id+". Head "+a[0].id+".");
      const chain=el(plot,"div",null,"cells chain");
      a.forEach((node,j)=>{
        const c=el(chain,"span",node.value,"cell"+(j===i?" hot":""));el(c,"small",node.id);
        el(chain,"span",j===a.length-1?(circle?"↩ "+a[0].id:"→ ∅"):type.value==="Doubly"?"⇄":"→","arrow");
      });
      el(plot,"small","Next link → "+(a[i+1]?.id??(circle?a[0].id:"NULL")));
    };
    const reset=()=>{a=[3,5,7].map((v,j)=>({value:v,id:"N"+(j+1)}));i=0;serial=3;draw("Start at the head.");};
    type.onchange=()=>draw("Links updated.");
    act("Head",()=>{i=0;draw("Returned to the head.");});
    act("Follow next",()=>{if(i===a.length-1&&type.value!=="Circular")return draw("Reached NULL.");
      i=(i+1)%a.length;draw("Followed one link.");});
    act("Previous",()=>{if(type.value!=="Doubly")return draw("No previous link in this representation.");
      if(!i)return draw("The head has no predecessor.");i--;draw("Followed prev.");});
    act("Insert after",()=>{if(a.length===9)return draw("Nine-node display limit reached.");
      const fresh={value:num(value),id:"N"+(++serial)};a.splice(i+1,0,fresh);draw("Spliced in "+fresh.id+".");});
    act("Unlink next",()=>{
      if(a.length===1)return draw("Keep one node for this exercise.");
      if(i===a.length-1&&type.value!=="Circular")return draw("No successor to remove.");
      const j=(i+1)%a.length, removed=a.splice(j,1)[0];if(j===0)i--;
      draw("Bypassed "+removed.id+". In C, free its storage once no references need it.");});
    act("Reverse",()=>{a.reverse();i=a.length-i-1;draw("Reversed the traversal order.");});
    act("Reset",reset);reset();
  }

  function linear() {
    const modes=["Stack","Queue","Circular queue","Deque","Min-priority queue"];
    const mode=field("Structure",modes[n<=24?0:n===28?2:n===29?3:n===30?4:1],modes);
    const value=field("Value",6,0);
    let a,head;
    const draw=message=>{
      const ring=mode.value===modes[2];
      if(ring){
        const slots=Array(6).fill("·");a.forEach((x,i)=>slots[(head+i)%6]=x);
        show(message+" Count "+a.length+". Front index "+head+". Next write index "+((head+a.length)%6)+".");
        row(slots,a.length?[head]:[],indices(slots));return;
      }
      const next=mode.value===modes[0]?a.length-1:mode.value===modes[4]?a.indexOf(Math.min(...a)):0;
      show(message+" "+(a.length?"Next removal: "+a[next]+".":"Empty structure."));
      row(a.length?a:["∅"],a.length?[next]:[],a.map((_,j)=>j===next?"next":j));
    };
    const push=front=>{
      if(a.length===6)return draw("Full. No element overwritten.");
      const v=num(value);if(front)a.unshift(v);else a.push(v);draw("Added "+v+".");
    };
    const take=back=>{
      if(!a.length)return draw("Underflow prevented.");
      const j=back||mode.value===modes[0]?a.length-1:mode.value===modes[4]?a.indexOf(Math.min(...a)):0;
      const v=a.splice(j,1)[0];if(mode.value===modes[2])head=(head+1)%6;
      draw("Removed "+v+".");
    };
    const add=act("Add",()=>push(false)), remove=act("Remove",()=>take(false));
    const front=act("Add front",()=>push(true)), back=act("Remove back",()=>take(true));
    const reset=()=>{
      a=[4,1,7];head=0;
      const stack=mode.value===modes[0], deque=mode.value===modes[3];
      front.hidden=back.hidden=!deque;
      add.textContent=stack?"Push":deque?"Add back":"Enqueue";
      remove.textContent=stack?"Pop":deque?"Remove front":"Dequeue";
      prompt.textContent=stack?"The top is on the right. Try to remove a value from an empty stack.":
        mode.value===modes[4]?"Smaller values have higher priority. Ties leave in arrival order. The display shows the unsorted storage.":
        "Capacity is six. Try filling the queue, removing two items and adding two more. Switching structure resets the example.";
      draw("Initial values.");
    };
    act("Reset",reset);mode.onchange=reset;reset();
  }
  function expressions() {
    prompt.textContent="Choose an infix expression. Step through postfix evaluation and watch the operand stack. The right operand comes off first.";
    const examples=[
      ["8 − 2 × 3","− 8 × 2 3","8 2 3 × −"],
      ["(8 − 2) × 3","× − 8 2 3","8 2 − 3 ×"],
      ["7 + 6 ÷ 3"," + 7 ÷ 6 3","7 6 3 ÷ +"],
      ["(3 + 5) × (9 − 7)","× + 3 5 − 9 7","3 5 + 9 7 − ×"]
    ];
    const select=field("Infix",examples[0][0],examples.map(s=>s[0]));
    let steps,tokens,prefix;
    const set=player(lab,i=>{
      const [stack,msg]=steps[i];show(msg);
      el(plot,"strong","Prefix  "+prefix);el(plot,"div","Postfix stream");
      row(tokens,[i-1]);el(plot,"div","Stack · top on right");row(stack.length?stack:["∅"],[stack.length-1]);
    });
    controls(()=>{
      const data=examples[select.selectedIndex];prefix=data[1];tokens=data[2].split(" ");
      const stack=[];steps=[[[],"Start with an empty stack."]];
      for(const token of tokens){
        let msg;
        if(/\d/.test(token)){stack.push(+token);msg="Push "+token+".";}
        else{
          const b=stack.pop(),a=stack.pop(),v=token==="+"?a+b:token==="−"?a-b:token==="×"?a*b:a/b;
          stack.push(v);msg="Pop "+b+", then "+a+". Push "+a+" "+token+" "+b+" = "+v+".";
        }
        steps.push([[...stack],msg]);
      }
      set(steps.length);
    });
  }

  function svg(width,height,title) {
    const ns="http://www.w3.org/2000/svg";
    const root=document.createElementNS(ns,"svg");
    root.setAttribute("viewBox","0 0 "+width+" "+height);
    root.setAttribute("role","img");root.setAttribute("aria-label",title);
    plot.append(root);
    function shape(kind,attrs,text) {
      const node=document.createElementNS(ns,kind);
      for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
      if(text!=null)node.textContent=text;
      root.append(node);
    }
    return {
      edge(a,b,hot=false,weight){
        shape("line",{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:hot?"on":""});
        if(weight!=null)shape("text",{x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,class:"weight"},weight);
      },
      node(pos,key,hot=false){
        const [x,y]=pos;
        shape("circle",{cx:x,cy:y,r:16,class:hot?"on":""});
        shape("text",{x,y},key);
      }
    };
  }
  function trees() {
    prompt.textContent="Enter up to nine distinct keys in insertion order. Compare a plain BST with an AVL tree, then follow a traversal. The height below counts edges.";
    const keys=field("Insertion order",n===37||n===38?"30 20 10 25 27 5":"4 2 6 1 3 5 7");
    const style=field("Tree",n===37||n===38?"AVL":"BST",["BST","AVL"]);
    const remove=(n===36||n===38)?field("Delete key",n===38?27:4,0,99):null;
    const order=field("Traversal","Inorder",["Inorder","Preorder","Postorder","Level order"]);
    let frames;
    const set=player(lab,i=>{
      const {root,msg,hot,path}=frames[i];show(msg);
      if(!root){row(["∅"]);return;}
      const pos=new Map(),edges=[];
      let x=0;
      function locate(t,depth){
        if(!t)return;
        locate(t.l,depth+1);
        pos.set(t,[26+42*x++,24+54*depth]);
        for(const c of [t.l,t.r])if(c)edges.push([t,c]);
        locate(t.r,depth+1);
      }
      locate(root,0);
      const g=svg(Math.max(150,x*42+10),52+54*height(root)-54,msg);
      edges.forEach(([a,b])=>g.edge(pos.get(a),pos.get(b)));
      for(const [t,p] of pos)g.node(p,t.k,t.k===hot);
      if(path.length)row(path,[path.length-1]);
    });
    function height(t){return t?1+Math.max(height(t.l),height(t.r)):0;}
    const balance=t=>height(t.l)-height(t.r);
    function rotate(t,left){
      const a=left?"r":"l",b=left?"l":"r",c=t[a];t[a]=c[b];c[b]=t;return c;
    }
    let actions;
    function insert(t,k){
      if(!t)return {k,l:null,r:null};
      if(k<t.k)t.l=insert(t.l,k);else t.r=insert(t.r,k);
      return rebalance(t);
    }
    function erase(t,k){
      if(k<t.k)t.l=erase(t.l,k);
      else if(k>t.k)t.r=erase(t.r,k);
      else{
        if(!t.l||!t.r)return t.l||t.r;
        let successor=t.r;while(successor.l)successor=successor.l;
        t.k=successor.k;t.r=erase(t.r,t.k);
      }
      return rebalance(t);
    }
    function rebalance(t){
      if(style.value==="AVL" && Math.abs(balance(t))>1){
        const left=balance(t)<0, branch=left?"r":"l";
        if(left?balance(t.r)>0:balance(t.l)<0){
          actions.push((left?"right":"left")+" at "+t[branch].k);
          t[branch]=rotate(t[branch],!left);
        }
        actions.push((left?"left":"right")+" at "+t.k);return rotate(t,left);
      }
      return t;
    }
    function compute() {
      const values=numbers(keys,9);
      if(new Set(values).size!==values.length)throw Error("Enter distinct keys for this tree.");
      let root=null;frames=[];
      for(const k of values){
        actions=[];root=insert(root,k);
        const message="Insert "+k+". "+(actions.length?"Rotate "+actions.join(", then ")+". ":"")+"Height "+(height(root)-1)+".";
        frames.push({root:structuredClone(root),hot:k,msg:message,path:[]});
      }
      if(remove){
        const k=num(remove); actions=[];
        let msg="Key "+k+" is absent. Tree unchanged.";
        if(values.includes(k)){
          root=erase(root,k);
          msg="Delete "+k+". "+(actions.length?"Rotate "+actions.join(", then ")+". ":"")+(root?"Height "+(height(root)-1)+".":"Tree empty.");
        }
        frames.push({root,msg,hot:root?.k,path:[]});
        if(!root){set(frames.length);return;}
      }
      const seq=[];
      function visit(t){
        if(!t)return;
        if(order.value==="Preorder")seq.push(t.k);
        visit(t.l);if(order.value==="Inorder")seq.push(t.k);
        visit(t.r);if(order.value==="Postorder")seq.push(t.k);
      }
      if(order.value==="Level order"){
        const q=[root];
        while(q.length){const t=q.shift();seq.push(t.k);if(t.l)q.push(t.l);if(t.r)q.push(t.r);}
      }else visit(root);
      seq.forEach((k,j)=>{
        let msg=order.value+" · visit "+k+".";
        if(n===35&&order.value==="Inorder"){
          let t=root;
          while(t.k!==k)t=k<t.k?t.l:t.r;
          msg+=t.r?" Follow the real right child and descend left to "+seq[j+1]+".":" Follow the thread to "+(seq[j+1]??"NULL")+".";
        }
        frames.push({root,hot:k,msg,path:seq.slice(0,j+1)});
      });
      set(frames.length);
    }
    act("Build",compute);controls(compute);
  }

  function btree() {
    prompt.textContent="Build a B-tree of minimum degree 2. A page holds at most three keys. Before descending into a full page, split it and promote the middle key.";
    const input=field("Distinct keys","10 20 5 6 12 30 7 17");
    let steps;
    const set=player(lab,i=>{
      const [root,msg,hot]=steps[i];show(msg);
      let level=[root],d=0;
      while(level.length){
        el(plot,"small","Level "+d++);
        row(level.map(t=>t.k.join(" | ")),indices(level).filter(j=>level[j].k.includes(hot)),level.map(t=>t.parent??"root"));
        level=level.flatMap(t=>t.c);
      }
    });
    function build(){
      const values=numbers(input,12);
      if(new Set(values).size!==values.length)throw Error("Enter distinct keys.");
      let root={k:[],c:[]};steps=[];
      function snapshot(msg,hot){
        function label(t){t.c.forEach((c,i)=>{c.parent="child "+i+" of "+t.k.join("/");label(c);});}
        label(root);steps.push([structuredClone(root),msg,hot]);
      }
      function split(p,i){
        const child=p.c[i],mid=child.k[1],right={k:child.k.splice(2),c:child.c.splice(2)};
        child.k.pop();p.k.splice(i,0,mid);p.c.splice(i+1,0,right);
        snapshot("Split a full page and promote "+mid+".",mid);
      }
      for(const k of values){
        if(root.k.length===3){root={k:[],c:[root]};split(root,0);}
        let t=root;
        while(t.c.length){
          let i=t.k.filter(x=>x<k).length;
          if(t.c[i].k.length===3){split(t,i);if(k>t.k[i])i++;}
          t=t.c[i];
        }
        t.k.push(k);t.k.sort((a,b)=>a-b);snapshot("Insert "+k+" into a leaf.",k);
      }
      set(steps.length);
    }
    act("Build",build);controls(build);
  }
  function heap() {
    prompt.textContent="Build a max-heap from the bottom up. Each extraction moves the largest remaining key into the sorted suffix.";
    const input=field("Keys","4 10 3 5 1");
    let frames;
    const set=player(lab,i=>{
      const [a,len,hot,msg]=frames[i];show(msg);
      const g=svg(360,205,msg), pos=a.map((_,j)=>{
        const d=Math.floor(Math.log2(j+1)),w=360/2**d;
        return [(j+1-2**d+.5)*w,d*53+23];
      });
      for(let j=1;j<len;j++)g.edge(pos[Math.floor((j-1)/2)],pos[j]);
      for(let j=0;j<len;j++)g.node(pos[j],a[j],hot.includes(j));
      row(a,hot,a.map((_,j)=>j<len?j:"sorted"));
    });
    function run(){
      const a=numbers(input);frames=[];
      let len=a.length;
      function snap(msg,...hot){frames.push([[...a],len,hot,msg]);}
      function down(i){
        while(i*2+1<len){
          let j=i*2+1;if(j+1<len&&a[j+1]>a[j])j++;
          if(a[i]>=a[j])break;
          [a[i],a[j]]=[a[j],a[i]];snap("Sift down. Exchange parent with its larger child.",i,j);i=j;
        }
      }
      snap("Read the array in level order.");
      for(let i=Math.floor(len/2)-1;i>=0;i--)down(i);
      snap("The maximum is at the root.",0);
      while(len>1){len--;[a[0],a[len]]=[a[len],a[0]];snap("Move "+a[len]+" to its final position.",len);down(0);}
      len=0;snap("All keys are in ascending order.");set(frames.length);
    }
    act("Build",run);controls(run);
  }

  function hashing(){
    prompt.textContent="Use h(k) = k mod m. Insert colliding keys, delete an earlier key and search for a later one. The × marker preserves a probe path. Changing method or size starts over.";
    const mode=field("Resolution",n===44?"Chaining":"Linear probing",["Linear probing","Chaining"]);
    const size=field("Slots","7",["5","7","11"]), key=field("Key",24,0,999);
    let buckets,m,count;
    const chain=()=>mode.value==="Chaining";
    function draw(msg,visited=[]){
      show(msg+" Load = "+count+"/"+m+" = "+(count/m).toFixed(2)+".");
      row(buckets.map(b=>!b?"×":b.length?b.join(" → "):"·"),visited,indices(buckets));
      if(visited.length)el(plot,"div","Visited "+visited.join(" → "),"visits");
    }
    function operate(k,op){
      const visited=[], start=k%m;
      let first=-1;
      for(let j=0;j<(chain()?1:m);j++){
        const i=(start+j)%m,b=buckets[i];
        visited.push(i);
        if(b?.includes(k)){
          if(op==="Delete"){
            if(chain())b.splice(b.indexOf(k),1);else buckets[i]=null;
            count--;return draw("Removed "+k+" from "+i+".",visited);
          }
          return draw(k+" is at "+i+".",visited);
        }
        if(chain()){first=i;break;}
        if(!b||!b.length){
          if(first<0)first=i;
          if(b)break;
        }
      }
      if(op!=="Insert")return draw(k+" is absent.",visited);
      if(first<0)return draw("Table full. Increase its size.",visited);
      if(!buckets[first])buckets[first]=[];
      buckets[first].unshift(k);count++;
      draw("Home "+start+". Placed "+k+" at "+first+".",visited);
    }
    function reset(){m=+size.value;count=0;buckets=Array.from({length:m},()=>[]);
      [10,17].forEach(k=>operate(k,"Insert"));draw("Keys 10 and 17 are present.");}
    for(const op of ["Insert","Find","Delete"])act(op,()=>operate(num(key),op));
    size.onchange=mode.onchange=reset;act("Reset",reset);reset();
  }

  function graph(){
    const modes=["BFS","DFS","Kruskal","Prim","Dijkstra"];
    prompt.textContent="Explore a weighted, undirected graph. Change the start vertex or the cost of B–C and compare the routes. BFS and DFS visit neighbours alphabetically and ignore costs.";
    const method=field("Algorithm",modes[n>=49?n-48:0],modes);
    const names="ABCDEF".split(""), start=field("Start","A",names), w=field("B–C cost",2,1,9);
    const pos=[[40,126],[138,38],[138,216],[272,38],[272,216],[370,126]];
    let edges,steps;
    const set=player(lab,i=>{
      const s=steps[i];show(s.msg);
      const g=svg(410,258,s.msg);
      edges.forEach(([a,b,c],id)=>g.edge(pos[a],pos[b],s.active.includes(id),c));
      names.forEach((name,j)=>g.node(pos[j],name,s.seen.includes(j)));
      if(s.cost)row(s.cost.map(x=>isFinite(x)?x:"∞"),s.seen,names);
      if(s.order.length)el(plot,"strong","Visit order · "+s.order.map(k=>names[k]).join(" → "));
      if(s.pending)el(plot,"div",s.pending,"visits");
    });
    function run(){
      const source=start.selectedIndex, algo=method.value;
      start.disabled=algo==="Kruskal";
      edges=[[0,1,4],[0,2,3],[1,2,num(w)],[1,3,5],[2,3,4],[2,4,6],[3,4,2],[3,5,6],[4,5,3]];
      const adj=names.map(()=>[]);
      edges.forEach(([a,b,c],id)=>{adj[a].push([b,c,id]);adj[b].push([a,c,id]);});
      adj.forEach(row=>row.sort((a,b)=>a[0]-b[0]));
      const seen=new Set(),active=[],order=[];
      steps=[];
      function snapshot(msg,pending,cost){
        steps.push({seen:[...seen],active:[...active],order:[...order],msg,pending,cost:cost?.slice()});
      }
      if(algo==="BFS"){
        const q=[source];seen.add(source);
        snapshot("Mark the start when it enters the queue.","Queue · "+names[source]);
        while(q.length){
          const u=q.shift();order.push(u);
          for(const [v,,id] of adj[u])if(!seen.has(v)){
            q.push(v);seen.add(v);active.push(id);
          }
          snapshot("Remove "+names[u]+" and enqueue its unseen neighbours.","Queue · "+(q.map(v=>names[v]).join(" ")||"empty"));
        }
      }else if(algo==="DFS"){
        const stack=[];
        function visit(u){
          seen.add(u);order.push(u);stack.push(u);
          snapshot("Enter "+names[u]+".","Call stack · "+stack.map(k=>names[k]).join(" "));
          for(const [v,,id] of adj[u])if(!seen.has(v)){active.push(id);visit(v);}
          stack.pop();snapshot("Return from "+names[u]+".","Call stack · "+(stack.map(k=>names[k]).join(" ")||"empty"));
        }
        visit(source);
      }else if(algo==="Prim"||algo==="Kruskal"){
        const parent=indices(names), find=u=>parent[u]===u?u:find(parent[u]);
        const sorted=indices(edges).sort((a,b)=>edges[a][2]-edges[b][2]);
        const prim=algo==="Prim";let total=0;
        if(prim)seen.add(source);
        snapshot(prim?"Grow from "+names[source]+".":"Consider edges from least to greatest weight. The choice of start does not matter.");
        while(active.length<5){
          const next=sorted.findIndex(id=>{
            const [a,b]=edges[id];return !prim || seen.has(a)!==seen.has(b);
          });
          const [id]=sorted.splice(next,1), [a,b,c]=edges[id], edge=names[a]+"–"+names[b];
          if(find(a)===find(b)){snapshot("Skip "+edge+". Both ends belong to one component.");continue;}
          parent[find(a)]=find(b);seen.add(a);seen.add(b);active.push(id);total+=c;
          snapshot("Take "+edge+" (weight "+c+"). "+(active.length===5?"Minimum spanning tree":"Running")+" cost = "+total+".");
        }
      }else{
        const d=names.map(()=>Infinity),via=names.map(()=>null);d[source]=0;
        snapshot("Tentative distances from "+names[source]+".",null,d);
        while(seen.size<names.length){
          const u=indices(names).filter(k=>!seen.has(k)).sort((a,b)=>d[a]-d[b])[0];
          seen.add(u);order.push(u);
          if(via[u]!=null)active.push(via[u]);
          const changes=[];
          for(const [v,c,id] of adj[u])if(!seen.has(v)&&d[v]>d[u]+c){
            d[v]=d[u]+c;via[v]=id;changes.push(names[v]+" = "+d[v]);
          }
          snapshot("Settle "+names[u]+" at distance "+d[u]+". "+(changes.length?"Improve "+changes.join(", ")+".":"No further improvement."),null,d);
        }
      }
      set(steps.length);
    }
    controls(run);
  }

  function sorting(){
    const modes=["Bubble","Selection","Insertion","Merge","Quicksort","Binary search"];
    const method=field("Method",modes[n===53?2:n===60?3:n-54],modes);
    const input=field("Values",n===59?"1 2 2 5 7 9":"7 2 5 2 1");
    const key=field("Target",2,0);
    let frames;
    const set=player(lab,i=>{
      const {a,hot,msg,checks}=frames[i];show(msg+" Key comparisons: "+checks+".");
      bars(a.map(t=>t.v),hot,a.map(t=>t.id));
      row(a.map(t=>t.v),hot,indices(a));
    });
    function build(){
      const search=method.value==="Binary search";
      key.parentElement.hidden=!search;
      prompt.textContent=search?"Use the leftmost match rule on a sorted array. The highlighted bars show the remaining interval or the match.":
        "Try duplicate values. Letters identify the original records, so you can check whether equal keys keep their order. The numbers below the cells are array indices.";
      const a=numbers(input).map((v,j)=>({v,id:String.fromCharCode(65+j)}));
      let checks=0;
      if(search&&a.some((t,i)=>i&&t.v<a[i-1].v))throw Error("Enter the values in nondecreasing order before binary search.");
      const target=search?num(key):0;
      frames=[];
      const snap=(msg,...hot)=>frames.push({a:[...a],msg,hot,checks});
      const swap=(i,j)=>{[a[i],a[j]]=[a[j],a[i]];};
      snap("Initial order.");
      if(search){
        let l=0,h=a.length;
        while(l<h){
          const m=Math.floor((l+h)/2);checks++;
          snap("Inspect index "+m+". "+a[m].v+(a[m].v<target?" < ":" ≥ ")+target+".",m);
          if(a[m].v<target)l=m+1;else h=m;
          snap("Keep the half-open interval ["+l+", "+h+").",...indices(a).slice(l,h));
        }
        if(l<a.length)checks++;
        if(l<a.length&&a[l].v===target)snap("First match at index "+l+".",l);else snap("Target absent. Insertion index "+l+".");
      }else if(method.value==="Merge"){
        function sort(lo,hi){
          if(hi-lo<2)return;
          const mid=Math.floor((lo+hi)/2);sort(lo,mid);sort(mid,hi);
          const merged=[];let i=lo,j=mid;
          while(i<mid&&j<hi){
            checks++;snap("Compare the next keys in the two runs. Take the left one on a tie.",i,j);
            merged.push(a[i].v<=a[j].v?a[i++]:a[j++]);
          }
          a.splice(lo,hi-lo,...merged,...a.slice(i,mid),...a.slice(j,hi));
          snap("Merge into positions "+lo+" through "+(hi-1)+".",...indices(a).slice(lo,hi));
        }
        sort(0,a.length);
      }else if(method.value==="Quicksort"){
        function sort(lo,hi){
          if(lo>=hi)return;
          let i=lo;const pivot=a[hi].v;
          for(let j=lo;j<hi;j++){
            checks++;snap("Compare "+a[j].v+" with the final pivot "+pivot+".",j,hi);
            if(a[j].v<pivot){swap(i,j);i++;}
          }
          swap(i,hi);snap("Place pivot "+pivot+" at index "+i+".",i);
          sort(lo,i-1);sort(i+1,hi);
        }
        sort(0,a.length-1);
      }else if(method.value==="Insertion"){
        for(let i=1;i<a.length;i++){
          let j=i;
          while(j>0){
            checks++;snap("Compare the next record with its left neighbour.",j-1,j);
            if(a[j-1].v<=a[j].v)break;
            swap(j,j-1);j--;
          }
          snap("The prefix through index "+i+" is sorted.",j);
        }
      }else if(method.value==="Selection"){
        for(let i=0;i<a.length-1;i++){
          let k=i;
          for(let j=i+1;j<a.length;j++){
            checks++;snap("Compare the candidate with the current minimum.",k,j);
            if(a[k].v>a[j].v)k=j;
          }
          swap(i,k);snap("Place the smallest remaining key at index "+i+".",i,k);
        }
      }else{
        for(let h=a.length-1;h>0;h--){
          let changed=false;
          for(let j=0;j<h;j++){
            checks++;
            const flip=a[j].v>a[j+1].v;
            snap(flip?"Out of order. Swap this pair.":"Keep this pair in its present order.",j,j+1);
            if(flip){swap(j,j+1);changed=true;}
          }
          snap("The largest key of this pass is in place.",h);if(!changed)break;
        }
      }
      if(!search)snap("Sorted. Original record order: "+a.map(t=>t.id).join(" ")+".");
      set(frames.length);
    }
    act("Run",build);controls(build);
  }

  function infix(){
    prompt.textContent="Convert an infix expression to postfix. Use single letters or digits, parentheses and + − * / ^. Exponentiation is right-associative in this model.";
    const input=field("Expression","A + B * (C - D)");
    let steps,tokens;
    const set=player(lab,i=>{
      const f=steps[i]; show(f.msg);
      if(f.error)return;
      el(plot,"strong","Input");row(tokens,[f.i]);
      el(plot,"strong","Operators · top at right");row(f.stack.length?f.stack:["∅"]);
      el(plot,"strong","Postfix");row(f.out.length?f.out:["∅"]);
    });
    function build(){
      tokens=[...input.value.replace(/\s/g,"").replaceAll("−","-")];
      const priority={"+":1,"-":1,"*":2,"/":2,"^":3}, stack=[],out=[];
      let operand=true;
      steps=[];
      const fail=msg=>{steps=[{msg,error:true}];set(1);};
      const save=(i,msg)=>steps.push({i,msg,out:[...out],stack:[...stack]});
      if(!tokens.length||tokens.length>21)return fail("Enter an expression of 1–21 symbols.");
      save(-1,"Start with an empty operator stack.");
      for(const [i,s] of tokens.entries()){
        if(operand && /[A-Za-z0-9]/.test(s)){
          out.push(s);operand=false;save(i,"Send "+s+" directly to the output.");
        }else if(operand && s==="("){
          stack.push(s);save(i,"Push the opening parenthesis.");
        }else if(!operand && s===")"){
          while(stack.length&&stack.at(-1)!=="(")out.push(stack.pop());
          if(!stack.length)return fail("Unmatched closing parenthesis at symbol "+(i+1)+".");
          stack.pop();save(i,"Emit operators back to the opening parenthesis. Discard the pair.");
        }else if(!operand && priority[s]){
          while(priority[stack.at(-1)]>priority[s] || (s!=="^"&&priority[stack.at(-1)]===priority[s])){
            out.push(stack.pop());save(i,"Emit "+out.at(-1)+" before pushing "+s+".");
          }
          stack.push(s);operand=true;save(i,"Push "+s+". Its right operand is still ahead.");
        }else return fail("Check symbol "+(i+1)+". Expected "+(operand?"an operand or opening parenthesis.":"an operator or closing parenthesis."));
      }
      if(operand||stack.includes("("))return fail("Complete the expression and match every opening parenthesis.");
      while(stack.length){out.push(stack.pop());save(-1,"Drain the stack. Emit "+out.at(-1)+".");}
      save(-1,"Postfix order: "+out.join(" ")+".");set(steps.length);
    }
    act("Convert",build);controls(build);
  }


  function generalized() {
    prompt.textContent="Enter a parenthesised list of single letters or digits, separated by commas. Follow the scan into each sublist and back. Try () for an empty list.";
    const input=field("Nested list","(a,(b,(c,d)),(),e)");
    let steps, cells;
    const set=player(lab,i=>{
      if(!steps.length)return show("");
      const [pos,depth,total,msg]=steps[i];
      show(msg+" Current depth "+depth+". Atoms visited "+total+".");
      row(cells,[pos]);
    });
    function build(){
      steps=[];set(1);
      cells=[...input.value.replace(/\s/g,"")];
      const frames=[];
      let pos=0,total=0,maxDepth=0;
      const invalid=()=>{throw Error("Enter a list such as (a,(b,c),()). Check the commas and parentheses near symbol "+(pos+1)+".");};
      function visit(depth){
        if(cells[pos]!=="(")invalid();
        maxDepth=Math.max(maxDepth,depth);
        frames.push([pos++,depth,total,depth===1?"Start at the outer list.":"Follow a child link into a sublist."]);
        let length=0;
        while(cells[pos]!==")"){
          if(length){if(cells[pos]!==",")invalid();pos++;}
          if(cells[pos]==="(")visit(depth+1);
          else if(/^[a-z0-9]$/i.test(cells[pos]||"")){
            frames.push([pos,depth,++total,"Count the atom "+cells[pos++]+"."]);
          }else invalid();
          length++;
        }
        const msg=depth===1?"Top-level length "+length+". Maximum depth "+maxDepth+".":
          length?"Resume the scan in the parent list.":"An empty list contributes no atoms. Return to its parent.";
        frames.push([pos++,Math.max(1,depth-1),total,msg]);
      }
      visit(1);
      if(pos!==cells.length)invalid();
      steps=frames;set(steps.length);
    }
    act("Run",build);controls(build);
  }

  function skipList() {
    prompt.textContent="Use 1–8 increasing keys. To make the lanes reproducible, every second key reaches level 1 and every fourth reaches level 2. Search from the top header H.";
    const input=field("Base keys","4 8 10 15 17 22 25"), target=field("Target",17,0);
    let keys,lanes,steps;
    const set=player(lab,i=>{
      if(!steps.length)return show("");
      const [level,at,msg]=steps[i];
      show("Level "+level+". "+msg);
      const pos=(l,k)=>[22+45*k,22+54*(2-l)];
      const diagram=svg(keys.length*45,152,"Three skip-list levels. Current key "+keys[at]+" on level "+level+".");
      lanes.forEach((lane,l)=>lane.forEach((k,j)=>{
        if(j)diagram.edge(pos(l,lane[j-1]),pos(l,k));
        if(l)diagram.edge(pos(l,k),pos(l-1,k));
      }));
      for(let j=1;j<=i;j++)diagram.edge(pos(...steps[j-1]),pos(...steps[j]),true);
      lanes.forEach((lane,l)=>lane.forEach(k=>diagram.node(pos(l,k),keys[k],l===level&&k===at)));
      el(plot,"small","Top to bottom · levels 2, 1 and 0. The highlighted path ends at "+keys[at]+".");
    });
    function build(){
      steps=[];set(1);
      const a=numbers(input,8), x=num(target);
      if(a.some((k,i)=>i&&k<=a[i-1]))throw Error("Enter distinct keys in strictly increasing order.");
      keys=["H",...a];
      lanes=[1,2,4].map(stride=>indices(keys).filter(k=>k%stride===0));
      let p=0;
      steps.push([2,0,"Look for "+x+". Advance only when the next key is smaller."]);
      for(let l=2;l>=0;l--){
        const stride=2**l;
        while(p+stride<keys.length&&keys[p+stride]<x){
          p+=stride;
          steps.push([l,p,"Move right to "+keys[p]+", which is below "+x+"."]);
        }
        if(l)steps.push([l-1,p,(p+stride>=keys.length?"End of lane.":"Next key "+keys[p+stride]+" is at least "+x+".")+" Descend at "+keys[p]+"."]);
      }
      const candidate=keys[p+1];
      const result=candidate===x?"Found "+x+" at base index "+p+".":
        x+" is absent. Insert after "+keys[p]+(candidate==null?" at the end.":" and before "+candidate+".");
      steps.push([0,candidate==null?p:p+1,result]);
      set(steps.length);
    }
    act("Search",build);controls(build);
  }

  function polynomial() {
    prompt.textContent="Add two sparse polynomials. Use descending powers of x from 9 to 0, up to six nonzero terms per list and integer coefficients from −99 to 99. Enter 0 for an empty list.";
    const left=field("P","4x^5 + 2x + 1"), right=field("Q","3x^3 - 2x");
    let steps,p,q;
    function parse(input,name){
      const s=input.value.trim().replace(/−/g,"-").replace(/\s*([+-])\s*/g,"$1");
      if(s==="0")return [];
      const terms=s.match(/[+-]?[^+-]+/g)||[];
      const invalid=()=>{throw Error("Enter "+name+" in descending powers, for example 3x^4 - x + 7. Check signs, coefficients and exponents.");};
      if(!terms.length||terms.join("")!==s||terms.length>6)invalid();
      let prev=10;
      return terms.map(t=>{
        const m=t.match(/^([+-]?)(\d{0,2})(x(?:\^([0-9]))?)?$/);
        if(!m||(!m[2]&&!m[3]))invalid();
        const c=(m[1]==="-"?-1:1)*Number(m[2]||1), e=m[3]?Number(m[4]??1):0;
        if(!c||e>=prev)invalid();
        prev=e;
        return [c,e];
      });
    }
    function term([c,e],i){
      const sign=c<0?"−":i?"+":"";
      const variable=e?"x"+(e===1?"":"⁰¹²³⁴⁵⁶⁷⁸⁹"[e]):"";
      return sign+(e&&Math.abs(c)===1?"":Math.abs(c))+variable;
    }
    const set=player(lab,k=>{
      if(!steps.length)return show("");
      const [i,j,sum,msg]=steps[k];show(msg);
      for(const [name,a,at] of [["P",p,i],["Q",q,j],["Sum",sum,-1]]){
        el(plot,"strong",name+(at===a.length?" · exhausted":""));
        row(a.length?a.map(term):[at===-1?"0":"∅"],[at]);
      }
    });
    function build(){
      steps=[];set(1);
      p=parse(left,"P");q=parse(right,"Q");
      const sum=[];
      let i=0,j=0;
      steps.push([0,0,[],"Compare the highlighted heads and emit the higher power first."]);
      while(i<p.length||j<q.length){
        const a=p[i],b=q[j];
        let msg;
        if(!b||(a&&a[1]>b[1])){sum.push(a);i++;msg="Copy "+term(a,0)+" from P and advance P.";}
        else if(!a||b[1]>a[1]){sum.push(b);j++;msg="Copy "+term(b,0)+" from Q and advance Q.";}
        else{
          const c=a[0]+b[0];
          if(c)sum.push([c,a[1]]);
          msg="Power "+a[1]+". "+a[0]+" + ("+b[0]+") = "+c+(c?". Append the combined term.":" so these terms cancel.")+" Advance both lists.";
          i++;j++;
        }
        steps.push([i,j,[...sum],msg]);
      }
      steps.push([i,j,sum,"Both lists are exhausted. P + Q = "+(sum.map(term).join(" ")||"0")+"."]);
      set(steps.length);
    }
    act("Add",build);controls(build);
  }

  function scheduling() {
    prompt.textContent = "Enter one to five CPU bursts of 1–12 units. Jobs arrive together at time 0 in the order A, B, C, D, E. No time is lost switching jobs. Compare the first response and total waiting time.";
    const policy = field("Policy","Round robin",["Round robin","FCFS"]);
    const bursts = field("Bursts","5 3 1"), quantum = field("Quantum",2,1,12);
    const name = i => "ABCDE"[i];
    let frames;
    const set = player(lab,i=>{
      const f = frames[i];
      show(f.message);
      if (f.error) {
        el(plot,"small","Correct the input to rebuild the schedule.");
        return;
      }
      el(plot,"strong","Ready queue at time "+f.time+" · front first");
      row(f.queue.length ? f.queue.map(name) : ["Idle"],f.queue.length ? [0] : [],
          f.queue.map(j=>f.left[j]+" left"));
      if (i) {
        const recent = frames.slice(Math.max(1,i-5),i+1);
        el(plot,"strong",i>6 ? "Last six CPU slices" : "CPU slices");
        row(recent.map(s=>name(s.job)),[recent.length-1],recent.map(s=>s.start+"–"+s.time));
      }
      el(plot,"strong","Response / waiting time so far");
      row(indices(f.left).map(name),[f.job],f.left.map((_,j)=>(f.response[j]??"—")+" / "+f.wait[j]));
    });
    function run() {
      const rr = policy.value === "Round robin";
      quantum.disabled = !rr;
      let values, q;
      try {
        values = numbers(bursts,5);
        if (values.some(v=>v<1||v>12)) throw Error("Enter one to five bursts of 1–12 units each.");
        q = rr ? num(quantum) : Infinity;
      } catch (e) {
        if (!e.message.startsWith("Enter ")) throw e;
        frames = [{error:true,message:"Enter one to five whole bursts from 1 to 12 and use a quantum from 1 to 12."}];
        set(1); return;
      }
      const queue = indices(values), left = [...values];
      const wait = values.map(()=>0), response = values.map(()=>null);
      let time = 0;
      frames = [];
      function save(message, job, start) {
        frames.push({message,job,start,time,queue:[...queue],left:[...left],wait:[...wait],response:[...response]});
      }
      save("At time 0, A is first. A dash means that the job has not run yet.");
      while (queue.length) {
        const job = queue.shift(), start = time, used = Math.min(left[job],q);
        response[job] ??= start;
        left[job] -= used;
        time += used;
        for (const other of queue) wait[other] += used;
        if (left[job]) queue.push(job);
        let msg = name(job)+" runs from "+start+" to "+time+(left[job] ? " and rejoins the rear." : " and finishes.");
        if (!queue.length) {
          const average = a => (a.reduce((sum,v)=>sum+v,0)/a.length).toFixed(2);
          msg += " Mean waiting time = "+average(wait)+". Mean response time = "+average(response)+".";
        }
        save(msg,job,start);
      }
      set(frames.length);
    }
    act("Run",run);
    controls(run);
  }

  function redBlack() {
    prompt.textContent = "Repair the red parent and child after inserting 1. Change the node colors and compare the five paths to black NIL leaves. Count black nodes below the root, including each final NIL.";
    const keys = [10,5,15,1], colors = ["Black","Red"];
    const fields = keys.map((k,i)=>field("Key "+k,colors[i?1:0],colors));
    const pos = [[180,26],[105,91],[240,91],[60,156],[30,221],[90,221],[150,156],[210,156],[270,156]];
    const edges = [[0,1],[0,2],[1,3],[3,4],[3,5],[1,6],[2,7],[2,8]];
    function draw() {
      const red = fields.map(f=>f.value==="Red");
      const bad = edges.filter(([a,b])=>red[a] && red[b]);
      const paths = [[1,3],[1,3],[1],[2],[2]];
      const counts = paths.map(p=>1+p.filter(j=>!red[j]).length);
      const unequal = new Set(counts).size>1;
      const issues = [];
      if (red[0]) issues.push("The root must be black.");
      for (const [a,b] of bad) issues.push(keys[a]+" and "+keys[b]+" are adjacent red nodes.");
      if (unequal) issues.push("The paths have unequal black counts.");
      const msg = issues.length ? "Invalid. "+issues.join(" ") : "Valid red-black tree. Black-height at 10 = "+counts[0]+".";
      show(msg);
      const labels = keys.map((k,i)=>k+(red[i]?"R":"B"));
      const g = svg(300,247,labels.join(", ")+". "+msg);
      for (const [a,b] of edges) g.edge(pos[a],pos[b],!!(red[a]&&red[b]));
      pos.forEach((p,i)=>{
        g.node(p,labels[i]??"NIL");
        const text = one("svg",plot).lastElementChild;
        const circle = text.previousElementSibling;
        circle.setAttribute("r",i<4?21:17);
        circle.style.fill = red[i] ? "#ae2430" : "#20242a";
        circle.style.stroke = "var(--fg-secondary)";
        text.style.fill = "#fff";
        text.style.fontSize = i<4 ? "16px" : "14px";
      });
      el(plot,"strong","Black counts by final link · L = left, R = right");
      row(counts,unequal ? indices(counts) : [],["1 L","1 R","5 R","15 L","15 R"]);
    }
    act("Reset",()=>{
      fields.forEach((f,i)=>f.value=colors[i?1:0]);
      draw();
    });
    controls(draw);
  }

  function btreeDelete() {
    prompt.textContent = "Build a two-level B-tree with minimum degree 2. Choose one root key and one to three distinct keys in each leaf. Step through the removals to see borrowing, merging and root contraction.";
    const root = field("Root",20,0,99), left = field("Left leaf","5 10");
    const right = field("Right leaf","25"), remove = field("Delete in order","25 5");
    let frames;
    const set = player(lab,i=>{
      const {pages,msg,hot} = frames[i];
      show(msg);
      if (!pages.length) return;
      const tree = pages.length>1;
      const positions = [[150,28],[73,112],[227,112]];
      const summary = pages.map(a=>a.join(", ")||"empty").join(" / ");
      const g = svg(300,tree?142:57,"Root, then any children. "+summary+". "+msg);
      if (tree) {
        g.edge(positions[0],positions[1]);
        g.edge(positions[0],positions[2]);
      }
      const picture = one("svg",plot);
      pages.forEach((keys,j)=>{
        const [x,y] = positions[j], w = keys.length>1 ? 138 : 78;
        const box = document.createElementNS(picture.namespaceURI,"rect");
        for (const [attr,val] of Object.entries({x:x-w/2,y:y-22,width:w,height:44,rx:5}))
          box.setAttribute(attr,val);
        box.style.fill = hot.includes(j) ? "var(--accent-wash)" : "var(--surface)";
        box.style.stroke = hot.includes(j) ? "var(--accent)" : "var(--fg-secondary)";
        box.style.strokeWidth = hot.includes(j) ? "2.5" : "1.5";
        const text = document.createElementNS(picture.namespaceURI,"text");
        text.setAttribute("x",x); text.setAttribute("y",y);
        text.textContent = keys.join(" | ")||"∅";
        picture.append(box,text);
      });
      el(plot,"small",tree ? "Height 1 · one separator, two leaves" : pages[0].length ? "Height 0 · the root is a leaf" : "Empty tree");
    });
    function run() {
      let k,a,b,targets;
      try {
        k=num(root);
        a=numbers(left,3).sort((x,y)=>x-y);
        b=numbers(right,3).sort((x,y)=>x-y);
        targets=numbers(remove,7);
        if (a.at(-1)>=k || b[0]<=k || new Set([...a,...b]).size!==a.length+b.length)
          throw Error("Enter distinct keys with every left key below the root and every right key above it.");
      } catch (e) {
        if (!e.message.startsWith("Enter ")) throw e;
        frames=[{pages:[],msg:e.message}]; set(1);return;
      }
      let pages=[[k],a,b];
      frames=[];
      function save(msg,...hot) { frames.push({pages:pages.map(p=>[...p]),msg,hot}); }
      save("Each non-root page must retain at least one key. The first target is "+targets[0]+".",0);
      for (const x of targets) {
        const j = pages.findIndex(p=>p.includes(x));
        if (j<0) { save(x+" is absent. No page changes.");continue; }
        if (pages.length===1) {
          pages[0].splice(pages[0].indexOf(x),1);
          save("Remove "+x+" from the leaf root."+(pages[0].length?"":" The tree is empty."),0);
          continue;
        }
        const old = pages[0][0];
        if (j===0 && (a.length>1 || b.length>1)) {
          const pred = a.length>1;
          pages[0][0] = pred ? a.pop() : b.shift();
          save("Replace "+x+" with its "+(pred?"predecessor ":"successor ")+pages[0][0]+". Its former leaf has a spare key and can safely give it up.",0,pred?1:2);
          continue;
        }
        if (a.length===1 && b.length===1) {
          pages=[[a[0],old,b[0]]];
          save("Neither sibling can lend. Merge both leaves with "+old+" and promote the merged page to root before deleting "+x+".",0);
          pages[0].splice(pages[0].indexOf(x),1);
          save("Remove "+x+". The two remaining keys fit in a single leaf root.",0);
          continue;
        }
        if (pages[j].length===1) {
          const fromLeft = j===2;
          if (fromLeft) { b.unshift(old); pages[0][0]=a.pop(); }
          else { a.push(old); pages[0][0]=b.shift(); }
          save("Borrow from the "+(fromLeft?"left":"right")+" sibling before deleting "+x+". Move "+old+" down and "+pages[0][0]+" up to preserve the key ranges.",0,1,2);
        }
        pages[j].splice(pages[j].indexOf(x),1);
        save("Remove "+x+" from the "+(j===1?"left":"right")+" leaf. Both leaves still meet the minimum.",j);
      }
      set(frames.length);
    }
    act("Run",run);
    controls(run);
  }

  if(n===2||n===3)memory();
  else if(n>=4&&n<=6)costs();
  else if(n<=9)arrays();
  else if(n<=12)records();
  else if(n===19)generalized();
  else if(n===20)skipList();
  else if(n===21)polynomial();
  else if(n<=22)linked();
  else if(n===25)infix();
  else if(n===26)expressions();
  else if(n===31)scheduling();
  else if(n<=31)linear();
  else if(n===32||n>=47&&n<=52)graph();
  else if(n<=38)trees();
  else if(n===39)redBlack();
  else if(n===40)btree();
  else if(n===41)btreeDelete();
  else if(n===42)heap();
  else if(n<=46)hashing();
  else sorting();
  lab.hidden=false;
})();
