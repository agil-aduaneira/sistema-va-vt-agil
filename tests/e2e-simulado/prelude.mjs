// Trecho injetado nas páginas dos harnesses: diálogos viram log e a "data de hoje" é fixa e configurável
// (?hoje=AAAA-MM-DD, padrão 2026-11-30), para provar que a competência atual vem do relógio.
export const PRELUDE = `<script>
window.__dialogos=[];
window.confirm=m=>{window.__dialogos.push('confirm: '+m);return true};
window.alert=m=>{window.__dialogos.push('alert: '+m)};
window.prompt=m=>{window.__dialogos.push('prompt: '+m);return window.__respostaPrompt||'motivo de teste'};
(function(){
  const hoje=new URLSearchParams(location.search).get('hoje')||sessionStorage.getItem('hoje-fixo')||'2026-11-30';
  try{sessionStorage.setItem('hoje-fixo',hoje)}catch(e){}
  const Real=Date, fixo=new Real(hoje+'T12:00:00').getTime();
  class FakeDate extends Real{constructor(...a){if(a.length===0)super(fixo);else super(...a)}static now(){return fixo}}
  window.Date=FakeDate; window.__hoje=hoje;
})();
</script>`;
