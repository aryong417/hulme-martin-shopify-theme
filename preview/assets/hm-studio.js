/* Layout interactions are deliberately quiet and respect reduced motion. */
(() => {
  if(window.Shopify?.designMode) document.body.classList.add('hm-editor-active');
  document.addEventListener('click',event=>{
    const selected=event.target.closest('.hm-nav-details');
    document.querySelectorAll('.hm-nav-details[open]').forEach(menu=>{if(menu!==selected)menu.open=false;});
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape')document.querySelectorAll('.hm-nav-details[open]').forEach(menu=>{menu.open=false;menu.querySelector('summary')?.focus();});
  });
  document.addEventListener('shopify:block:select',event=>{
    const details=event.target.closest('details');
    if(details)details.open=true;
  });
})();
