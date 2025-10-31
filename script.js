// V10: reverse calculation reduces silver MC (₹/g) and gold MC (%) equally (split reduction) to match target total.
// Frontend-only app (localStorage persistence).

const GST_RATE = 0.03;
let items = [];
let billNo = parseInt(localStorage.getItem('jp_bill_no')||'0',10) || 0;

function init(){
  // set today's date and default bill no
  const today = new Date().toISOString().slice(0,10);
  const dateInput = document.getElementById('bill_date');
  if(!dateInput.value) dateInput.value = today;
  document.getElementById('bill_no_input').value = billNo + 1;
  bind();
  loadHistory();
  renderItems();
}

function bind(){
  document.getElementById('addBtn').addEventListener('click', onAdd);
  document.getElementById('clearBtn').addEventListener('click', clearItemForm);
  document.getElementById('applyReverse').addEventListener('click', applyReverse);
  document.getElementById('resetReverse').addEventListener('click', resetReverse);
  document.getElementById('saveBill').addEventListener('click', saveBill);
  document.getElementById('printBill').addEventListener('click', printInvoice);
  document.getElementById('shareWA').addEventListener('click', shareWhatsApp);
  document.getElementById('clearAll').addEventListener('click', clearAll);
}

function onAdd(){ addItemFromForm(); }

function addItemFromForm(){
  const type = document.getElementById('item_type').value;
  const w = parseFloat(document.getElementById('it_w').value||0);
  const rateRaw = document.getElementById('it_rate').value;
  const rate = rateRaw===''? '' : parseFloat(rateRaw);
  const makingRaw = document.getElementById('it_mc').value;
  const making = makingRaw===''? 0 : parseFloat(makingRaw);
  const desc = document.getElementById('it_desc').value || (type==='silver'?'Silver item':'Gold item');
  if(!w) return alert('Enter weight');
  const mcValue = (type==='silver') ? making : ((rate||0)*(making/100));
  const baseRate = (rate===''? 0 : rate);
  const value = w * (baseRate + mcValue);
  items.push({type,desc,w,rate,making,mcValue,value});
  renderItems();
  clearItemForm();
}

function clearItemForm(){
  document.getElementById('it_w').value='';
  document.getElementById('it_rate').value='';
  document.getElementById('it_mc').value='';
  document.getElementById('it_desc').value='';
}

function renderItems(){
  const tbody = document.querySelector('#itemsTable tbody');
  if(!tbody) return;
  tbody.innerHTML='';
  let sub = 0;
  items.forEach((it, idx)=>{
    sub += it.value;
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${idx+1}</td>
      <td>${it.type}</td>
      <td>${it.desc}</td>
      <td>${it.w}</td>
      <td>${it.rate===''? '-' : it.rate}</td>
      <td>${it.type==='silver'? ('₹'+(it.making||0).toFixed(2)) : ((it.making||0).toFixed(2)+'%')}</td>
      <td class="right">₹${it.value.toFixed(2)}</td>
      <td><button class="btn del" onclick="deleteItem(${idx})">X</button></td>`;
    tbody.appendChild(tr);
  });
  updateSummary(sub);
}

function updateSummary(sub){
  const gst = sub * GST_RATE;
  const cgst = gst/2;
  const sgst = gst/2;
  const total = sub + gst;
  document.getElementById('subtotal').textContent = '₹' + sub.toFixed(2);
  document.getElementById('total_gst').textContent = '₹' + gst.toFixed(2);
  document.getElementById('cgst').textContent = '₹' + cgst.toFixed(2);
  document.getElementById('sgst').textContent = '₹' + sgst.toFixed(2);
  document.getElementById('grand_total').textContent = '₹' + total.toFixed(2);
}

function deleteItem(i){
  items.splice(i,1);
  renderItems();
}

// NEW reverse: reduce making charges equally between silver (₹/g) and gold (%) to reach target grand total.
// Strategy:
// 1) compute current subtotal & grand total
// 2) compute difference = currentGrand - targetGrand (positive means need to reduce MC)
// 3) split difference equally to silver and gold (half each). Convert silver-reduction to ₹/g, gold-reduction to percentage points.
// 4) apply reductions across items of each type proportionally (but we implement uniform decrease per unit as per request)
// 5) ensure no making becomes negative; if hit zero, remaining reduction moves to the other type.
function applyReverse(){
  const target = parseFloat(document.getElementById('rev_total').value||0);
  if(!target) return alert('Enter target total');
  const subtotal = items.reduce((s,it)=> s + it.value, 0);
  if(subtotal <= 0) return alert('Add items first');
  const currentGST = subtotal * GST_RATE;
  const currentGrand = subtotal + currentGST;
  const diff = currentGrand - target;
  if(Math.abs(diff) < 0.01) return alert('Already matching target');
  if(diff <= 0) return alert('Target is greater than current total — reverse reduces making only');
  // Determine totals for silver and gold
  const silverWeightTotal = items.filter(i=>i.type==='silver').reduce((s,i)=> s + i.w, 0);
  const goldBaseTotal = items.filter(i=>i.type==='gold').reduce((s,i)=> s + (i.w * (i.rate||0)), 0);
  // split reduction equally
  let silverReductionAmount = diff/2;
  let goldReductionAmount = diff - silverReductionAmount; // ensures full coverage
  // convert silver reduction to per-gram decrease
  let silverDecPerG = silverWeightTotal>0 ? silverReductionAmount / silverWeightTotal : 0;
  // convert gold reduction to % points: goldReductionAmount / goldBaseTotal -> fraction, *100 -> percent points
  let goldDecPercent = goldBaseTotal>0 ? (goldReductionAmount / goldBaseTotal) * 100 : 0;
  // Apply reductions but ensure no negative making:
  // For silver: making is in ₹/g stored in item.making
  // For gold: making is percentage stored in item.making
  // If any reduction would make an item negative, cap at zero and move leftover to other type.
  let leftoverSilver=0, leftoverGold=0;
  if(silverDecPerG>0 && silverWeightTotal>0){
    // check if any silver item would go negative
    let minPossible = Math.min(...items.filter(i=>i.type==='silver').map(i=>i.making || 0), Infinity);
    if(silverDecPerG > minPossible){
      // reduce only up to minPossible -> compute actual amount reduced and leftover
      const actualDec = minPossible;
      const actualReducedAmount = actualDec * silverWeightTotal;
      leftoverSilver = silverReductionAmount - actualReducedAmount;
      silverDecPerG = actualDec;
    }
  }
  if(goldDecPercent>0 && goldBaseTotal>0){
    let minGoldPct = Math.min(...items.filter(i=>i.type==='gold').map(i=>i.making || 0), Infinity);
    if(goldDecPercent > minGoldPct){
      const actualDecPct = minGoldPct;
      const actualReducedAmount = (actualDecPct/100) * goldBaseTotal;
      leftoverGold = goldReductionAmount - actualReducedAmount;
      goldDecPercent = actualDecPct;
    }
  }
  // If leftovers exist, shift from one side to another if possible
  if(leftoverSilver > 0 && goldBaseTotal>0){
    // convert leftoverSilver (₹) to percent points on gold
    const extraPct = (leftoverSilver / goldBaseTotal) * 100;
    goldDecPercent += extraPct;
    leftoverSilver = 0;
  }
  if(leftoverGold > 0 && silverWeightTotal>0){
    const extraPerG = leftoverGold / silverWeightTotal;
    silverDecPerG += extraPerG;
    leftoverGold = 0;
  }
  // apply final reductions to items
  items = items.map(i=>{
    if(i.type==='silver'){
      const newMaking = Math.max(0, (i.making||0) - silverDecPerG);
      const newMcValue = newMaking; // ₹/g
      const newVal = i.w * ((i.rate||0) + newMcValue);
      return {...i, making: newMaking, mcValue: newMcValue, value: newVal};
    } else {
      const newMakingPct = Math.max(0, (i.making||0) - goldDecPercent);
      const newMcValue = (i.rate||0) * (newMakingPct/100);
      const newVal = i.w * (i.rate||0) + i.w * (i.rate||0) * (newMakingPct/100);
      return {...i, making: newMakingPct, mcValue: newMcValue, value: newVal};
    }
  });
  // Re-render and done
  renderItems();
  alert('Reverse applied — making charges adjusted. Verify totals.');
}

function resetReverse(){
  alert('Reset reverse: reload page to restore original making values (no persistent history of originals).');
}

// Save bill locally with customer, computed totals, and items. Auto increments bill number.
function saveBill(){
  if(items.length===0) return alert('No items to save');
  const cust = document.getElementById('cust_name').value || '';
  const mob = document.getElementById('cust_mobile').value || '';
  const date = document.getElementById('bill_date').value || new Date().toISOString().slice(0,10);
  const billInputNo = parseInt(document.getElementById('bill_no_input').value || (billNo+1),10);
  const computed = computeTotals();
  const data = {
    id: billInputNo,
    date: date,
    customer: {name: cust, mobile: mob},
    items: items,
    computed
  };
  const arr = JSON.parse(localStorage.getItem('jp_bills')||'[]');
  arr.push(data);
  localStorage.setItem('jp_bills', JSON.stringify(arr));
  billNo = billInputNo;
  localStorage.setItem('jp_bill_no', billNo);
  document.getElementById('bill_no_input').value = billNo + 1;
  alert('Saved bill #' + data.id);
  loadHistory();
  // clear items for next bill
  items = [];
  renderItems();
  clearItemForm();
}

function computeTotals(){
  const subtotal = items.reduce((s,it)=> s + it.value,0);
  const gst = subtotal * GST_RATE;
  return {subtotal, gst, total: subtotal + gst, sgst: gst/2, cgst: gst/2};
}

function loadHistory(){
  const box = document.getElementById('historyList');
  const arr = JSON.parse(localStorage.getItem('jp_bills')||'[]').slice().reverse();
  box.innerHTML = '';
  arr.forEach(b => {
    const el = document.createElement('div');
    el.className = 'saved';
    el.innerHTML = `<div><strong>Bill #${b.id}</strong> — ${new Date(b.date).toLocaleString ? new Date(b.date).toLocaleString() : b.date}</div>
      <div>${b.customer.name || ''} ${b.customer.mobile || ''}</div>
      <div class="muted">Total: ₹${b.computed.total.toFixed(2)}</div>
      <div style="margin-top:6px"><button class="btn" onclick='reprint(${b.id})'>Print</button> <button class="btn" onclick='shareSaved(${b.id})'>Share</button></div>`;
    box.appendChild(el);
  });
}

function reprint(id){
  const arr = JSON.parse(localStorage.getItem('jp_bills')||'[]');
  const b = arr.find(x=>x.id===id);
  if(!b) return alert('Bill not found');
  openInvoicePrint(b);
}

function shareSaved(id){
  const arr = JSON.parse(localStorage.getItem('jp_bills')||'[]');
  const b = arr.find(x=>x.id===id);
  if(!b) return alert('Bill not found');
  shareInvoiceToWhatsApp(b);
}

function shareWhatsApp(){
  const cust = {name: document.getElementById('cust_name').value||'', mobile: document.getElementById('cust_mobile').value||''};
  const bill = { id: parseInt(document.getElementById('bill_no_input').value|| (billNo+1),10), date: document.getElementById('bill_date').value||new Date().toISOString(), customer: cust, items: items, computed: computeTotals() };
  shareInvoiceToWhatsApp(bill);
}

function shareInvoiceToWhatsApp(bill){
  // Build professional invoice block as WhatsApp text
  const lines = [];
  lines.push('JP JEWELLERS — OFFICIAL INVOICE');
  lines.push('--------------------------------');
  lines.push(`Bill #: ${bill.id}    Date: ${new Date(bill.date).toLocaleString()}`);
  if(bill.customer && bill.customer.name) lines.push(`Customer: ${bill.customer.name} | ${bill.customer.mobile || ''}`);
  lines.push('');
  lines.push('Items:');
  bill.items.forEach((it, idx)=>{
    const desc = it.desc || (it.type==='silver' ? 'Silver' : 'Gold');
    if(it.type==='silver'){
      lines.push(`${idx+1}. ${desc} — ${it.w}g @ ${it.rate===''? '—' : it.rate} + MC ₹${(it.making||0).toFixed(2)} = ₹${it.value.toFixed(2)}`);
    } else {
      lines.push(`${idx+1}. ${desc} — ${it.w}g @ ${it.rate} + MC ${it.making.toFixed(2)}% = ₹${it.value.toFixed(2)}`);
    }
  });
  lines.push('');
  lines.push(`Subtotal: ₹${bill.computed.subtotal.toFixed(2)}`);
  lines.push(`GST (3%): ₹${bill.computed.gst.toFixed(2)}  (CGST: ₹${bill.computed.cgst.toFixed(2)} | SGST: ₹${bill.computed.sgst.toFixed(2)})`);
  lines.push(`Grand Total: ₹${bill.computed.total.toFixed(2)}`);
  lines.push('--------------------------------');
  lines.push('Thank you for shopping with JP JEWELLERS');
  const txt = encodeURIComponent(lines.join('\n'));
  window.open('https://wa.me/?text=' + txt, '_blank');
}

function printInvoice(){
  const bill = { id: parseInt(document.getElementById('bill_no_input').value|| (billNo+1),10), date: document.getElementById('bill_date').value||new Date().toISOString(), customer: {name: document.getElementById('cust_name').value||'', mobile: document.getElementById('cust_mobile').value||''}, items: items, computed: computeTotals() };
  openInvoicePrint(bill);
}

function openInvoicePrint(bill){
  // populate invoice template and open print
  const tpl = document.getElementById('invoiceTemplate');
  document.getElementById('inv_no').textContent = bill.id;
  document.getElementById('inv_date').textContent = new Date(bill.date).toLocaleDateString();
  document.getElementById('inv_cust').textContent = bill.customer.name || '';
  document.getElementById('inv_mob').textContent = bill.customer.mobile || '';
  const tbody = document.getElementById('inv_items');
  tbody.innerHTML = '';
  let sub=0;
  bill.items.forEach((it, idx)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${idx+1}</td><td>${it.desc||it.type}</td><td>${it.w}</td><td>${it.rate===''? '-' : it.rate}</td><td>${(it.type==='silver' ? '₹'+(it.making||0).toFixed(2) : it.making.toFixed(2)+'%')}</td><td class="right">₹${it.value.toFixed(2)}</td>`;
    tbody.appendChild(tr);
    sub += it.value;
  });
  const gst = sub * GST_RATE;
  const cgst = gst/2; const sgst = gst/2; const total = sub + gst;
  document.getElementById('inv_sub').textContent = '₹' + sub.toFixed(2);
  document.getElementById('inv_gst').textContent = '₹' + gst.toFixed(2);
  document.getElementById('inv_cgst').textContent = '₹' + cgst.toFixed(2);
  document.getElementById('inv_sgst').textContent = '₹' + sgst.toFixed(2);
  document.getElementById('inv_total').textContent = '₹' + total.toFixed(2);
  // show and print
  const inv = document.getElementById('invoiceTemplate');
  inv.style.display = 'block';
  window.print();
  setTimeout(()=>{ inv.style.display = 'none'; }, 700);
}

function clearAll(){ if(confirm('Clear all items?')){ items=[]; renderItems(); } }

// initialize on DOM ready
window.addEventListener('DOMContentLoaded', init);
