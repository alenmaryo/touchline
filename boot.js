(function (G) {
'use strict';
const FM = G.FM, UI = FM.UI;
function start(data) {
  if (data && data.save && FM.load(data.save)) {
    UI.screen = FM.S.phase === 'seasonEnd' ? 'seasonEnd' : FM.S.phase === 'sacked' ? 'sacked' : 'hub';
    UI.tab = data.tab || 'home';
  } else UI.screen = FM.mpJoinLink && FM.mpJoinLink() ? 'mp' : 'title';
  FM.startLoop();
  FM.render();
}
const hot = G.claude && G.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => ({ save: UI.screen === 'title' || UI.screen === 'setup' ? null : FM.serialize(), tab: UI.tab }));
if (hot && hot.ready) hot.ready(start); else start({});
})(window);
