// The topics of the news page: [address, name, words in a title]. Used by the website and by the "Chủ đề" list in the post editor.
const TOPICS = [
  ['phong-tuc', 'Phong tục và tâm linh', /kiêng|phong tục|tâm linh|nghi thức|nghi lễ|cúng|điếu văn|49 ngày|vong hồn|vàng mã/],
  ['thu-tuc', 'Thủ tục và chuẩn bị hậu sự', /thủ tục|cần làm gì|khai tử|chuẩn bị|tẩm liệm|khâm liệm/],
  ['chi-phi-dich-vu', 'Chi phí và dịch vụ', /chi phí|bảng giá|giá rẻ|trọn gói|trại hòm|quan tài|tiêu chuẩn iso|iso 9001/],
  ['hoa-tang-tro-cot', 'Hỏa táng, tro cốt và nghĩa trang', /hỏa táng|hoả táng|tro cốt|hũ cốt|nghĩa trang/],
  ['nha-tang-le', 'Nhà tang lễ', /nhà tang lễ|nhà quàn|vãng sanh/],
  ['ton-giao', 'Tang lễ theo tôn giáo', /công giáo|phật giáo|cao đài|tin lành|người hoa/],
  ['bao-chi', 'Báo chí và tin công ty', /báo chí|đưa tin|vinh dự|chúc mừng/],
];
// For posts without a chosen topic. The last match wins: the lower topics are the more specific ones.
const topicFromTitle = (title) => TOPICS.findLast(([, , words]) => words.test(title.normalize('NFC').toLowerCase())) || TOPICS[1];
if (typeof module !== 'undefined') module.exports = { TOPICS, topicFromTitle };
