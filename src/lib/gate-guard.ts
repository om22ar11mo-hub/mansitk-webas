// حارس البوابة اللي بيشتغل قبل أي JS: السكربت ده بيتحط في <head> وبيلفّ الزائر
// على /gate على طول لو الصفحة محتاجة حساب ومفيش جلسة محفوظة.
// السبب: التحويل كان بيحصل جوه الراوتر بعد ما الباندل كله يحمّل، فالصفحة كانت
// تقعد على شاشة البداية على النت الضعيف (اتنين reload كمان) قبل ما البوابة تظهر.
// القايمة دي لازم تفضل متطابقة مع راوتس src/routes/_authenticated.
export const GATE_GUARD = `(function(){try{
var p=location.pathname;
var guarded=["/account","/adhkar","/admin","/ai","/announcements","/chat","/courses","/exam","/hadith","/learn-sign","/mate","/messages","/notes","/plant","/quran","/read","/reviews","/search","/sign","/study","/subjects","/support","/teachers/","/videos","/weaknesses"];
var need=false;
for(var i=0;i<guarded.length;i++){var g=guarded[i];if(p===g||p.indexOf(g.charAt(g.length-1)==="/"?g:g+"/")===0){need=true;break;}}
if(!need)return;
var has=false;
try{has=Object.keys(localStorage).some(function(k){return k.indexOf("sb-")===0&&k.indexOf("-auth-token")>0;});}catch(e){}
if(has)return;
var kind="browse";
if(p.indexOf("/videos/")===0)kind="video";
else if(p.indexOf("/read/")===0)kind="read";
else if(p==="/chat"||p.indexOf("/chat/")===0||p==="/ai"||p.indexOf("/ai/")===0||p==="/messages"||p.indexOf("/messages/")===0)kind="chat";
var next=p+location.search;
if(kind==="video"){location.replace("/auth?next="+encodeURIComponent(next));return;}
location.replace("/gate?kind="+kind+"&next="+encodeURIComponent(next));
}catch(e){}})();`;
