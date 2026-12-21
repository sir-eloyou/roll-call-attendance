module.exports=[(()=>{"use strict";return[62925,a=>{var b=a.i(7997),c=a.i(71618);let d=`(function () {
  try {
    var stored = localStorage.getItem('rollcall-theme-v1');
    if (stored !== 'dark' && stored !== 'light') {
      stored = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.dataset.theme = stored;
    document.documentElement.style.colorScheme = stored;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', stored === 'dark' ? '#09090b' : '#fafafa');
  } catch (error) {}
})();`;a.s(["default",0,function({children:a}){return(0,b.jsx)("html",{lang:"en",suppressHydrationWarning:!0,children:(0,b.jsxs)("body",{children:[(0,b.jsx)(c.default,{id:"theme-init",strategy:"beforeInteractive",dangerouslySetInnerHTML:{__html:d}}),a]})})},"metadata",0,{title:"Roll Call — Attendance Book",description:"A simple attendance book for your class members. Mark present, late, or absent, then download a PDF report for one day or a date range.",icons:{icon:"/icon.png"}},"viewport",0,{width:"device-width",initialScale:1,themeColor:"#fafafa"}])},11153,a=>{var b=a.i(44536);a.n(b)},24951,(a,b,c)=>{b.exports=a.r(18622)},7997,(a,b,c)=>{b.exports=a.r(24951).vendored["react-rsc"].ReactJsxRuntime},11857,(a,b,c)=>{b.exports=a.r(24951).vendored["react-rsc"].ReactServerDOMTurbopackServer}]})(),18622,(a,b,c)=>{b.exports=a.x("next/dist/compiled/next-server/app-page-turbo.runtime.prod.js",()=>require("next/dist/compiled/next-server/app-page-turbo.runtime.prod.js"))},19325,function(a){a.n(a.i(62925))},44536,(a,b,c)=>{let{createClientModuleProxy:d}=a.r(11857);a.n(d("[project]/node_modules/next/dist/client/script.js"))},71618,(a,b,c)=>{b.exports=a.r(11153)}];

//# sourceMappingURL=%5Broot-of-the-server%5D__0epbcafqmwygj._.js.map