# سيرفر الأونلاين — نسخة Cloudflare (مجانية، بدون بطاقة)

نفس بروتوكول `server/index.js` (Render) لكنه يعمل كـ Worker + Durable Object على Cloudflare.
الفرق المهم: طلبات الصداقة والدعوات المرسلة لصديق غير متصل تُحفظ في تخزين Durable Object
(لمدة 3 أيام، حد 40 رسالة لكل لاعب) فلا تضيع عند إعادة تشغيل السيرفر.

## النشر من الجوال (بدون كمبيوتر)

1. افتح https://dash.cloudflare.com وأنشئ حساباً مجانياً (بريد + كلمة سر فقط، لا تُطلب بطاقة).
2. من القائمة اختر **Workers & Pages** ثم **Create** ثم **Import a repository** (أو Connect to Git).
3. اربط حساب GitHub واختر المستودع `carcass-of-a-barren-land`.
4. في الإعدادات (الاسم يجب أن يطابق `name` في ملفي `wrangler.jsonc`، وهو `carcass-of-a-barren-land`):
   - **Worker name:** `carcass-of-a-barren-land` (الاسم الافتراضي عند استيراد المستودع)
   - **Root directory:** اتركه كما هو (`/`)؛ يوجد `wrangler.jsonc` في جذر المستودع يشير إلى `server-cf/src/index.js`. ويعمل أيضاً لو جعلته `server-cf`.
   - **Build command:** اتركه فارغاً
   - **Deploy command:** `npx wrangler deploy`
5. اضغط **Save and Deploy**.
6. بعد النجاح سيظهر رابط مثل `https://carcass-of-a-barren-land.<اسمك>.workers.dev`. افتحه في المتصفح:
   يجب أن ترى نصاً يبدأ بـ `OK - jeefat-alqahl online relay`.
7. أعطني الرابط وأنا أضعه في اللعبة بصيغة `wss://carcass-of-a-barren-land.<اسمك>.workers.dev`.

> أسماء الأزرار في لوحة Cloudflare قد تختلف قليلاً عمّا ذُكر أعلاه؛ الفكرة: مشروع Worker جديد من مستودع GitHub، مجلد الجذر `server-cf`.

## الحدود المجانية (للعلم)

- 100,000 طلب/يوم. كل رسالة WebSocket واردة تُحسب بنسبة 20:1 (أي نحو 2 مليون رسالة/يوم).
- اللاعب داخل العالم يرسل نحو 15-20 رسالة/ثانية، أي نحو طلب واحد/ثانية لكل لاعب،
  فالسعة التقريبية 25-30 ساعة لعب إجمالية يومياً. كافية لنسخة تجريبية بين الأصدقاء.
- ما يحدث عند تجاوز الحد غير موثّق بوضوح؛ المتوقع أن العمليات تفشل حتى اليوم التالي دون أي فاتورة.
- لا يوجد اتصال مفتوح = لا تكلفة. Durable Object واحد عالمي يحمل كل اللاعبين.

## تجربة محلية

```
cd server-cf
npm install
npx wrangler dev --local --port 8787
```
ثم اتصل بـ `ws://localhost:8787`.
