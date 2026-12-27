// Bài gợi ý, xếp từ ngắn đến dài. Lượt xem và nhãn CC lấy từ YouTube ngày 27/12/2026.
// Thêm bài: chép một dòng, đổi mã video (11 ký tự trong link).
const V = (id, title, who, min, views) => ({ id, title, who, min, views });
export const catalog = {
  en: [
    V('nIwU-9ZTTJc', 'Bình đẳng giới', 'Emma Watson', 4, '6,4 triệu'),
    V('8S0FDjFBj8o', 'Cách nói sao cho có vẻ thông minh (hài)', 'Will Stephen', 6, '15 triệu'),
    V('jG-4kBIDAzA', 'Hãy tin chính mình', 'Selena Gomez', 7, '8,4 triệu'),
    V('eIho2S0ZahI', 'Nói sao để người khác muốn nghe', 'Julian Treasure', 10, '52 triệu'),
    V('o_XVt5rdpFY', 'Bí quyết học một ngôn ngữ mới', 'Lýdia Machová', 11, '12 triệu'),
    V('36m1o-tM05g', 'Triết lý sống hạnh phúc', 'Sam Berns', 13, '54 triệu'),
    V('8KkKuTCFvzI', 'Điều gì làm nên cuộc sống tốt đẹp', 'Robert Waldinger', 13, '30 triệu'),
    V('w-HYZv6HzAs', 'Tự tin là một kỹ năng', 'Ivan Joseph', 13, '32 triệu'),
    V('arj7oStGLkU', 'Trong đầu người hay trì hoãn', 'Tim Urban', 14, '62 triệu'),
    V('UF8uR6Z6KLc', 'Phát biểu tốt nghiệp Stanford 2005', 'Steve Jobs', 15, '49 triệu'),
    V('Ge7c7otG2mk', 'Nói ngoại ngữ như đang chơi game', 'Marianna Pascal', 15, '18 triệu'),
    V('5MgBikgcWnY', '20 giờ đầu tiên để học bất cứ thứ gì', 'Josh Kaufman', 19, '44 triệu'),
  ],
  zh: [
    V('j_t0XlFoCjU', 'Mượn sức từ chính khó khăn của mình', 'Hứa Vinh Hoành 許榮宏', 9, '3,2 triệu'),
    V('a3CbSDzW2N0', 'Ba hiểu lầm khi thoát khỏi đám cháy', 'Thái Tông Hàn 蔡宗翰', 9, '4,9 triệu'),
    V('snZ811wvjjw', 'Để cuộc đời không còn tiếc nuối', 'Trần Vĩnh Nghi 陳永儀', 14, '1,9 triệu'),
    V('Lm4vgG-0loo', 'Đừng coi kim cương là bi thủy tinh', 'Lưu Đại Vĩ 劉大偉', 14, '1,9 triệu'),
    V('uiJ4zibW8_M', 'Nhìn lại những cảm xúc tiêu cực', 'Trần Vĩnh Nghi 陳永儀', 15, '3 triệu'),
    V('5YIT-byVUOY', 'Nội tâm mạnh mới là mạnh thật', 'Hứa Phong Nguyên 許峰源', 18, '1,7 triệu'),
    V('wWnUczsfGv0', 'Khoa học não bộ và cách phụ nữ suy nghĩ', 'Hồng Lan 洪蘭', 19, '2,8 triệu'),
    V('O2ucDApdbvs', 'Vì sao không nên "theo đuổi" tình yêu', 'Trương Quốc Dương 張國洋', 22, '2,5 triệu'),
  ],
};
