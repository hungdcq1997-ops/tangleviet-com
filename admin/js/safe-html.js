// Page text goes into the admin's own screens for editing. Scripts are allowed to run there, so anything that could run is taken out first.
// Parsed in a separate, inactive document: nothing loads or runs before the clean-up.
function safeNodes(html) {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelectorAll('script,style,link,meta,base,iframe,object,embed,form,input,button,template,animate,set,animateMotion,animateTransform').forEach((el) => el.remove());
  for (const el of body.querySelectorAll('*')) {
    for (const { name, value } of [...el.attributes]) {
      if (/^on|^srcdoc$/i.test(name) || /^(javascript|data:text)/i.test(value.replace(/[\u0000-\u0020]/g, ''))) el.removeAttribute(name);
    }
  }
  return [...body.childNodes];
}
