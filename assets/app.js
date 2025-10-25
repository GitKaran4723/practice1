// Load three JSON plans and show tasks for a selected date.
(function(){
  const plans = [ 'upscplan.json', 'ugcnetplan.json', 'ssbplan.json' ];
  const cache = { upsc: null, ugc: null, ssb: null };
  let triedNearest = false;

  const datePicker = document.getElementById('datePicker');
  const displayDate = document.getElementById('displayDate');
  const plansContainer = document.getElementById('plansContainer');
  let debugPanel = null;
  const includeUPSC = document.getElementById('includeUPSC');
  const includeUGC = document.getElementById('includeUGC');
  const includeSSB = document.getElementById('includeSSB');
  const includeCrossYear = document.getElementById('includeCrossYear');
  const todayBtn = document.getElementById('todayBtn');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const refreshBtn = document.getElementById('refreshBtn');
  const printBtn = document.getElementById('printBtn');
  const clearBtn = document.getElementById('clearBtn');

  function toYMD(d){ return d.toISOString().slice(0,10); }
  function formatReadable(ymd){
    if(!ymd) return '';
    // Expecting "YYYY-MM-DD"
    const parts = String(ymd).split('-');
    if(parts.length === 3){
      const [y,m,d] = parts;
      return `${d.padStart(2,'0')}-${m.padStart(2,'0')}-${y}`;
    }
    const dt = new Date(ymd+'T00:00:00');
    if(isNaN(dt)) return ymd;
    const dd = String(dt.getDate()).padStart(2,'0');
    const mm = String(dt.getMonth()+1).padStart(2,'0');
    const yy = dt.getFullYear();
    return `${dd}-${mm}-${yy}`;
  }

  function setDateInput(d){ datePicker.value = toYMD(d); updateView(); }
  todayBtn.addEventListener('click', ()=> setDateInput(new Date()));
  prevBtn.addEventListener('click', ()=> { let d = new Date(datePicker.value); d.setDate(d.getDate()-1); setDateInput(d); });
  nextBtn.addEventListener('click', ()=> { let d = new Date(datePicker.value); d.setDate(d.getDate()+1); setDateInput(d); });
  refreshBtn.addEventListener('click', ()=> loadPlans(true));
  // Print via prepared single-page table
  printBtn.addEventListener('click', ()=> {
    const ymd = datePicker.value || toYMD(new Date());
    prepareAndPrint(ymd);
  });
  clearBtn.addEventListener('click', clearSavedForDate);

  datePicker.addEventListener('change', updateView);
  if(includeUPSC) includeUPSC.addEventListener('change', updateView);
  if(includeUGC) includeUGC.addEventListener('change', updateView);
  if(includeSSB) includeSSB.addEventListener('change', updateView);

  // load plans (cached)
  async function loadPlans(force=false){
    try{
      const [upsc,ugc,ssb] = await Promise.all(plans.map(p=> fetch(p+'?v=1').then(r=>r.json())));
      cache.upsc = upsc; cache.ugc = ugc; cache.ssb = ssb;

      updateView();
    }catch(err){
      plansContainer.innerHTML = `<div class="plan">Error loading plans. Ensure you are serving this page via http. (${err.message})</div>`;
      console.error(err);
    }
  }

  // unify tasks for a given date from all three plans
  function tasksForDate(ymd){
    const items = [];
    // dedupe set to avoid duplicate tasks when merging exact/nearest and cross-year matches
    const seen = new Set();
    function pushUnique(obj){
      const key = `${obj.source}::${obj.label}::${obj.text}`;
      if(!seen.has(key)){
        seen.add(key);
        items.push(obj);
      }
    }
    // Helper to find nearest day (in days) in a plan's weeks
    function dateDiffDays(a,b){ return Math.round((a - b) / (1000*60*60*24)); }
    function findNearestDayInWeeks(weeks, ymd){
      let best = null; let bestDiff = Infinity; let bestDay=null; let bestWeek=null;
      const target = new Date(ymd+'T00:00:00');
      weeks.forEach(week=>{
        (week.days||[]).forEach(d=>{
          if(!d.date) return;
          const cur = new Date(d.date+'T00:00:00');
          const diff = Math.abs(dateDiffDays(cur, target));
          if(diff < bestDiff){ bestDiff = diff; best = d; bestWeek = week; bestDay = d; }
        });
      });
      return {day: bestDay, week: bestWeek, diff: bestDiff};
    }

    // UPSC
    if(cache.upsc){
      let pushed=false;
      cache.upsc.forEach(week=>{
        if(!week.days) return;
        const goal = (week.week_summary && (week.week_summary.goal || week.week_summary.week_goal)) || week.unit || week.theme || '';
        week.days.forEach(d=>{
          if(d.date===ymd){
            pushed = true;
            Object.entries(d.topics||{}).forEach(([label,arr])=>{
              (arr||[]).forEach((txt,idx)=> pushUnique({source:'UPSC',label, text:txt, goal: (goal || 'UPSC')}));
            });
            if(d.note) pushUnique({source:'UPSC',label:'note',text:d.note, goal: (goal || 'UPSC')});
          }
        });
      });
      // if nothing found, find nearest within 7 days
      if(!pushed){
        const nearest = findNearestDayInWeeks(cache.upsc, ymd);
          if(nearest && nearest.day && nearest.diff <= 7){
          const d = nearest.day; const week = nearest.week; const goal = (week.week_summary && (week.week_summary.goal || week.week_summary.week_goal)) || week.unit || week.theme || '';
          Object.entries(d.topics||{}).forEach(([label,arr])=>{ (arr||[]).forEach(txt=> pushUnique({source:'UPSC',label, text: txt + ` (nearest ${formatReadable(d.date)})`, goal: (goal || 'UPSC')})); });
          if(d.note) pushUnique({source:'UPSC',label:'note',text:d.note + ` (nearest ${formatReadable(d.date)})`, goal: (goal || 'UPSC')});
        }
      }
    }

    if(cache.ugc){
      let pushed=false;
      cache.ugc.forEach(week=>{
        const goal = (week.week_summary && (week.week_summary.week_goal || week.week_summary.planned_weight)) || week.theme || '';
        (week.days||[]).forEach(d=>{
          if(d.date===ymd){
            pushed=true;
            const topics = d.topics || {};
            Object.entries(topics).forEach(([k,arr])=> (arr||[]).forEach(x=> pushUnique({source:'UGC-NET', label:k, text:x, goal: (goal || 'UGC-NET')})));
            (d.tasks||[]).forEach(t=> pushUnique({source:'UGC-NET', label:'task', text:t.task, goal: (goal || 'UGC-NET')}));
          }
        });
      });
      if(!pushed){
        const nearest = findNearestDayInWeeks(cache.ugc, ymd);
        if(nearest && nearest.day && nearest.diff <= 7){
          const d = nearest.day; const week = nearest.week; const goal = (week.week_summary && (week.week_summary.week_goal || week.week_summary.planned_weight)) || week.theme || '';
          const topics = d.topics || {};
          Object.entries(topics).forEach(([k,arr])=> (arr||[]).forEach(x=> pushUnique({source:'UGC-NET', label:k, text: x + ` (nearest ${d.date})`, goal: (goal || 'UGC-NET')})));
          (d.tasks||[]).forEach(t=> pushUnique({source:'UGC-NET', label:'task', text: (t.task || '') + ` (nearest ${d.date})`, goal: (goal || 'UGC-NET')}));
        }
      }
    }

    if(cache.ssb){
      let pushed=false;
      cache.ssb.forEach(week=>{
        const goal = week.unit || week.theme || (week.week_summary && (week.week_summary.goal||week.week_summary.week_goal)) || '';
        (week.days||[]).forEach(d=>{
          if(d.date===ymd){
            pushed=true;
            (d.topics||[]).forEach(x=> pushUnique({source:'SSB', label:'topic', text:x, goal: (goal || 'SSB')}));
            (d.practice||[]).forEach(x=> pushUnique({source:'SSB', label:'practice', text:x, goal: (goal || 'SSB')}));
            (d.tasks||[]).forEach(t=> pushUnique({source:'SSB', label:'task', text: typeof t === 'string' ? t : (t.task || ''), goal: (goal || 'SSB')}));
            if(d.note) pushUnique({source:'SSB', label:'note', text:d.note, goal: (goal || 'SSB')});
          }
        });
      });
      if(!pushed){
        const nearest = findNearestDayInWeeks(cache.ssb, ymd);
        if(nearest && nearest.day && nearest.diff <= 7){
          const d = nearest.day; const week = nearest.week; const goal = week.unit || week.theme || (week.week_summary && (week.week_summary.goal||week.week_summary.week_goal)) || '';
          (d.topics||[]).forEach(x=> pushUnique({source:'SSB', label:'topic', text:x + ` (nearest ${d.date})`, goal: (goal || 'SSB')}));
          (d.practice||[]).forEach(x=> pushUnique({source:'SSB', label:'practice', text:x + ` (nearest ${d.date})`, goal: (goal || 'SSB')}));
          (d.tasks||[]).forEach(t=> pushUnique({source:'SSB', label:'task', text:( typeof t === 'string' ? t : (t.task || '')) + ` (nearest ${d.date})`, goal: (goal || 'SSB')}));
          if(d.note) pushUnique({source:'SSB', label:'note', text:d.note + ` (nearest ${d.date})`, goal: (goal || 'SSB')});
        }
      }
    }

    // populate seen with current items so month-day matches don't duplicate
    items.forEach(it=> seen.add(`${it.source}::${it.label}::${it.text}`));

    // Decide whether to run month-day (MM-DD) fallback: when no items OR user enabled cross-year matches
    const wantsCrossYear = includeCrossYear ? includeCrossYear.checked : false;
    if(items.length === 0 || wantsCrossYear){
      try{
        const targetMMDD = ymd.slice(5); // "MM-DD"
        // UPSC month-day matches
        if(cache.upsc){
          cache.upsc.forEach(week=>{
            (week.days||[]).forEach(d=>{
              if(d && d.date && d.date.slice(5) === targetMMDD){
                Object.entries(d.topics||{}).forEach(([label,arr])=>{ (arr||[]).forEach(txt=> pushUnique({source:'UPSC', label, text: txt + ` (matched ${d.date})`, goal: ((week.week_summary && (week.week_summary.goal || week.week_summary.week_goal)) || week.unit || week.theme || 'UPSC')})); });
                if(d.note) pushUnique({source:'UPSC', label:'note', text: d.note + ` (matched ${d.date})`, goal: ((week.week_summary && (week.week_summary.goal || week.week_summary.week_goal)) || week.unit || week.theme || 'UPSC')});
              }
            });
          });
        }
        // UGC-NET month-day matches
        if(cache.ugc){
          cache.ugc.forEach(week=>{
            (week.days||[]).forEach(d=>{
              if(d && d.date && d.date.slice(5) === targetMMDD){
                const topics = d.topics || {};
                Object.entries(topics).forEach(([k,arr])=> (arr||[]).forEach(x=> pushUnique({source:'UGC-NET', label:k, text: x + ` (matched ${d.date})`, goal: ((week.week_summary && (week.week_summary.week_goal || week.week_summary.planned_weight)) || week.theme || 'UGC-NET')})));
                (d.tasks||[]).forEach(t=> pushUnique({source:'UGC-NET', label:'task', text: (t.task||'') + ` (matched ${d.date})`, goal: ((week.week_summary && (week.week_summary.week_goal || week.week_summary.planned_weight)) || week.theme || 'UGC-NET')}));
              }
            });
          });
        }
        // SSB month-day matches
        if(cache.ssb){
          cache.ssb.forEach(week=>{
            (week.days||[]).forEach(d=>{
              if(d && d.date && d.date.slice(5) === targetMMDD){
                (d.topics||[]).forEach(x=> pushUnique({source:'SSB', label:'topic', text: x + ` (matched ${d.date})`, goal: (week.unit || week.theme || (week.week_summary && (week.week_summary.goal||week.week_summary.week_goal)) || 'SSB')}));
                (d.practice||[]).forEach(x=> pushUnique({source:'SSB', label:'practice', text: x + ` (matched ${d.date})`, goal: (week.unit || week.theme || (week.week_summary && (week.week_summary.goal||week.week_summary.week_goal)) || 'SSB')}));
                (d.tasks||[]).forEach(t=> pushUnique({source:'SSB', label:'task', text: (typeof t === 'string' ? t : (t.task||'')) + ` (matched ${d.date})`, goal: (week.unit || week.theme || (week.week_summary && (week.week_summary.goal||week.week_summary.week_goal)) || 'SSB')}));
                if(d.note) pushUnique({source:'SSB', label:'note', text: d.note + ` (matched ${d.date})`, goal: (week.unit || week.theme || (week.week_summary && (week.week_summary.goal||week.week_summary.week_goal)) || 'SSB')});
              }
            });
          });
        }
      }catch(e){ console.warn('month-day fallback failed', e); }
    }

    return items;
  }

  function exactMatchesForPlan(planKey, ymd){
    const arr = cache[planKey]; if(!arr) return 0;
    let cnt = 0;
    arr.forEach(week=>{ (week.days||[]).forEach(d=>{ if(d && d.date===ymd) cnt++; }); });
    return cnt;
  }

  // gather all dates present in plans
  function getAllPlanDates(){
    const out = new Set();
    ['upsc','ugc','ssb'].forEach(k=>{
      const arr = cache[k]; if(!arr) return;
      arr.forEach(week=>{ (week.days||[]).forEach(d=>{ if(d && d.date) out.add(d.date); }); });
    });
    return Array.from(out).sort();
  }

  function findNearestAcrossPlans(ymd){
    const dates = getAllPlanDates();
    if(dates.length===0) return null;
    const target = new Date(ymd+'T00:00:00');
    let best=null, bestDiff=Infinity;
    dates.forEach(d=>{
      const cur = new Date(d+'T00:00:00');
      const diff = Math.abs(Math.round((cur - target)/(1000*60*60*24)));
      if(diff < bestDiff){ bestDiff = diff; best = d; }
    });
    return {date: best, diff: bestDiff};
  }

  function storageKeyForDate(ymd){ return `dailyplanner:${ymd}`; }

  function loadSaved(ymd){ const raw = localStorage.getItem(storageKeyForDate(ymd)); return raw? JSON.parse(raw) : {}; }
  function saveSaved(ymd,obj){ localStorage.setItem(storageKeyForDate(ymd), JSON.stringify(obj)); }

  function clearSavedForDate(){ const ymd = datePicker.value; if(!ymd) return; localStorage.removeItem(storageKeyForDate(ymd)); updateView(); }

  function createTaskId(source, idx){ return `${source}::${idx}`; }

  function updateView(){
    const ymd = datePicker.value || toYMD(new Date());
    displayDate.textContent = formatReadable(ymd);
    const itemsAll = tasksForDate(ymd);
    // show debug info if panel exists
    if(debugPanel){
      const debugObj = {
        selectedDate: ymd,
        totalItemsFound: itemsAll.length,
        perPlanExactMatches: {
          upsc: exactMatchesForPlan('upsc', ymd),
          ugc: exactMatchesForPlan('ugc', ymd),
          ssb: exactMatchesForPlan('ssb', ymd)
        },
        nearestAcrossPlans: findNearestAcrossPlans(ymd),
        samplePlanDatesCount: getAllPlanDates().length
      };
      debugPanel.textContent = JSON.stringify(debugObj, null, 2);
    }
    let items = itemsAll;
    // filter by plan checkboxes
    const showUPSC = includeUPSC ? includeUPSC.checked : true;
    const showUGC = includeUGC ? includeUGC.checked : true;
    const showSSB = includeSSB ? includeSSB.checked : true;
    items = items.filter(it => {
      if(it.source === 'UPSC') return showUPSC;
      if(it.source === 'UGC-NET') return showUGC;
      if(it.source === 'SSB') return showSSB;
      return true;
    });
    const saved = loadSaved(ymd);

    if(items.length===0){
      // try auto-selecting nearest available plan date once
      if(!triedNearest){
        const nearest = findNearestAcrossPlans(ymd);
        if(nearest && nearest.date && nearest.date !== ymd){
          triedNearest = true;
          datePicker.value = nearest.date;
          displayDate.textContent = formatReadable(nearest.date);
          // re-run view for the nearest date
          const evt = new Event('change'); datePicker.dispatchEvent(evt);
          return;
        }
      }
      plansContainer.innerHTML = `<div class="plan compact">No tasks found for ${formatReadable(ymd)}</div>`; return;
    }

    // group by source
    const grouped = {};
    items.forEach((it,i)=>{ grouped[it.source] = grouped[it.source] || []; grouped[it.source].push(Object.assign({id:createTaskId(it.source,i)}, it)); });

    plansContainer.innerHTML = '';
    const plansDiv = document.createElement('div'); plansDiv.className='plans';

    Object.entries(grouped).forEach(([src,arr])=>{
      const panel = document.createElement('div'); panel.className='plan';
      panel.innerHTML = `<h2>${src} — ${arr.length} item(s)</h2>`;
      arr.forEach((task, idx)=>{
        const id = task.id;
        const row = document.createElement('div'); row.className='task';
        const left = document.createElement('div'); left.className='left';
  const chk = document.createElement('input'); chk.type='checkbox'; chk.checked = !!(saved[id] && saved[id].done);
  // read-only / print-only: disable interactive controls so page is only for print
  chk.disabled = true;
        left.appendChild(chk);
        const body = document.createElement('div'); body.className='body';
        const txt = document.createElement('div'); txt.className='compact'; txt.textContent = task.text;
        const meta = document.createElement('div'); meta.className='meta'; meta.textContent = `${task.label}`;
        const remark = document.createElement('textarea'); remark.rows=2; remark.placeholder='Remarks (printed)'; remark.value = (saved[id] && saved[id].remark) || '';
        remark.readOnly = true; remark.disabled = true;

        body.appendChild(txt); body.appendChild(meta);
        const remarkWrap = document.createElement('div'); remarkWrap.className='remark'; remarkWrap.appendChild(remark);
  body.appendChild(remarkWrap);
        row.appendChild(left); row.appendChild(body);
        panel.appendChild(row);
      });
      plansDiv.appendChild(panel);
    });

    plansContainer.appendChild(plansDiv);
  }

    // Build a compact printable table and trigger print
    function prepareAndPrint(ymd){
      const itemsAll = tasksForDate(ymd);
      const showUPSC = includeUPSC ? includeUPSC.checked : true;
      const showUGC = includeUGC ? includeUGC.checked : true;
      const showSSB = includeSSB ? includeSSB.checked : true;
      const items = itemsAll.filter(it => {
        if(it.source === 'UPSC') return showUPSC;
        if(it.source === 'UGC-NET') return showUGC;
        if(it.source === 'SSB') return showSSB;
        return true;
      });
      const saved = loadSaved(ymd);
      // Build table rows
      const table = document.createElement('table');
      table.className = 'print-table';
      const thead = document.createElement('thead');
      thead.innerHTML = `<tr><th>S.No</th><th>Relation</th><th>Task</th><th>Status</th><th>Remarks</th></tr>`;
      table.appendChild(thead);
      const tbody = document.createElement('tbody');

      items.forEach((it, i)=>{
        const id = createTaskId(it.source, i);
        const state = saved[id] || {};
        const tr = document.createElement('tr');
        
        tr.innerHTML = `<td>${i+1}</td>
          
          <td>${escapeHtml(it.source)}</td>
          <td>${escapeHtml(it.text)}</td>
          <td>${state.done? 'Done' : ''}</td>
          <td>${escapeHtml(state.remark||'')}</td>`;
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);

      // Insert into DOM as print-area
      let existing = document.querySelector('.print-area');
      if(existing) existing.remove();
      const wrap = document.createElement('div'); wrap.className='print-area';
      const title = document.createElement('div'); title.className='print-title'; title.textContent = `Tasks for ${formatReadable(ymd)}`;
      wrap.appendChild(title); wrap.appendChild(table);
      document.body.appendChild(wrap);

      // Give browser a tick to render then print
      setTimeout(()=>{
        window.print();
        // remove print area after print
        setTimeout(()=>{ wrap.remove(); }, 500);
      }, 50);
    }

    function escapeHtml(s){ if(!s) return ''; return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

  // initialize
  (function init(){
    const today = new Date();
    datePicker.value = toYMD(today);
    // create debug panel for troubleshooting (temporary)
    try{
      debugPanel = document.createElement('pre');
      debugPanel.id = 'debugPanel';
      debugPanel.style.cssText = 'background:#111;color:#0f0;padding:8px;border-radius:4px;max-height:220px;overflow:auto;font-size:12px;margin:8px 0;';
      const container = document.getElementById('controls') || document.body;
      container.parentNode.insertBefore(debugPanel, plansContainer);
    }catch(e){ console.warn('debug panel init failed', e); }
    loadPlans();
  })();

})();
