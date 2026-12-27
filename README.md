# Yểng

Web app luyện nói theo video YouTube (tiếng Anh, tiếng Trung), phụ đề song ngữ Việt. Không cần cài gì để build.

## Đưa lên mạng
Đặt cả thư mục lên một chỗ có https, ví dụ GitHub Pages: Settings > Pages > Deploy from a branch > main > / (root).
Mở bằng file trên máy sẽ không chạy, vì YouTube và mic cần địa chỉ https.

## Cài lên iPhone
Mở địa chỉ bằng Safari > Chia sẻ > Thêm vào MH chính. Dán khóa Gemini trong Cài đặt trên từng máy.
Không ghi khóa vào mã nguồn.

## Các file
- `js/app.js`: màn hình và thao tác
- `js/gemini.js`: chép lời, dịch, tra từ, chấm giọng
- `js/catalog.js`: danh sách bài gợi ý, thêm bớt ở đây
- `js/practice.js`: vòng nói theo, lặp tới khi đúng (mức đạt ở `passed`)
- `js/player.js`: trình phát YouTube
- `js/recorder.js`: ghi âm, đổi sang WAV
- `js/text.js`: đọc link, tách từ, mốc giờ, SRT/VTT
- `js/share.js`: chia sẻ link kèm khóa
- `js/store.js`: lưu trên máy

## Giới hạn
- Chỉ đọc được video công khai. Bài hát và đoạn hát được bỏ qua.
- Mốc giờ do Gemini ước lượng, chỉnh ở nút Phụ đề. Từ sáng lên theo độ dài chữ, không phải mốc giờ từng từ.
- Điểm phát âm là nhận xét của AI, không phải phép đo âm học.
