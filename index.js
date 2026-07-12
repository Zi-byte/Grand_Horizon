export default {
  async fetch(request, env, ctx) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
    }

    try {
      const data = await request.json();
      
      const finalName = data.guestName || data.guest_name || data.name || data.fullName || data.full_name || "Unknown";
      const finalEmail = data.guestEmail || data.guest_email || data.email || "no-email@domain.com";
      const finalRoom = data.roomType || data.room_type || data.room || data.roomCategory || data.room_category || "Standard Sanctuary";
      const finalCheckIn = data.checkIn || data.check_in || data.checkbin || data.check_in_date || data.checkInDate || data.date || "2026-07-08";
      const finalNights = parseInt(data.nights || data.total_nights || data.totalNights) || 1;
      const finalGuestCount = parseInt(data.guest_count || data.guestCount) || 1;

      // 💵 မြန်မာကျပ်ငွေဖြင့် အခြေခံအခန်းဈေးနှုန်း သတ်မှတ်ခြင်း
      let roomPrice = 50000; 
      if (finalRoom.includes("Deluxe Ocean Suite")) {
        roomPrice = 150000;
      } else if (finalRoom.includes("Executive Twin Bed")) {
        roomPrice = 90000;
      }

      // ၃ ယောက်ထက်ပိုမှ ၁ ယောက်လျှင် ၁၀,၀၀၀ ကျပ် ထပ်ပေါင်းမည့် Logic
      const extraCharge = finalGuestCount > 3 ? (finalGuestCount - 3) * 10000 : 0;
      const totalPayment = (roomPrice + extraCharge) * finalNights;

      // Database Binding စစ်ဆေးခြင်း
      const database = env.DB || env.hotel_db;
      if (!database) {
        return new Response(JSON.stringify({ success: false, error: "Database binding missing" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      // Database ထဲသို့ ဒေတာသွင်းခြင်း (guest_count နှင့် total_payment ပါဝင်သည်)
      await database.prepare(
        `INSERT INTO guest_bookings (guest_name, guest_email, room_type, check_in, nights, guest_count, total_payment) 
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(finalName, finalEmail, finalRoom, finalCheckIn, finalNights, finalGuestCount, totalPayment).run();

      // Email စနစ် (Resend)
      if (env.RESEND_API_KEY) {
        ctx.waitUntil(
          (async () => {
            const directQrImageUrl = "https://i.ibb.co/YF0rt3pP/KBZ.png";

            // 1️⃣ ဧည့်သည် (Guest) ထံသို့ အီးမေးလ်ပို့ခြင်း
            if (finalEmail !== "no-email@domain.com" && finalEmail.includes("@")) {
              try {
                const guestEmailHtml = `
                  <div style="font-family: sans-serif; padding: 25px; max-width: 500px; margin: 0 auto; border: 1px solid #e0e0e0; border-radius: 12px; background-color: #ffffff; color: #333333;">
                    <div style="text-align: center; margin-bottom: 20px;">
                      <h2 style="color: #1e3a8a; margin: 0; font-size: 24px;">✨ Booking Confirmed</h2>
                      <p style="color: #6b7280; font-size: 14px; margin-top: 5px;">Destiny Hotel Booking Service</p>
                    </div>
                    <hr style="border: none; border-top: 1px solid #f3f4f6; margin: 20px 0;" />
                    <p style="font-size: 16px;">Dear <strong>${finalName}</strong>,</p>
                    <p style="font-size: 14px; color: #4b5563;">သင့်ရဲ့ Booking ကို လက်ခံရရှိပြီးပါပြီ။ ကျသင့်ငွေကို အောက်ပါအတိုင်း တွက်ချက်ထားပါတယ်ဗျာ။</p>
                    
                    <div style="background-color: #f8fafc; padding: 15px; border-radius: 8px; margin: 15px 0; font-size: 14px;">
                      <p style="margin: 5px 0;"><strong>Room Category:</strong> ${finalRoom}</p>
                      <p style="margin: 5px 0;"><strong>Price per Night:</strong> ${roomPrice.toLocaleString()} Ks</p>
                      <p style="margin: 5px 0;"><strong>Total Guests:</strong> ${finalGuestCount} Person(s)</p>
                      <p style="margin: 5px 0;"><strong>Total Nights:</strong> ${finalNights} Night(s)</p>
                      <hr style="border: none; border-top: 1px dashed #cbd5e1;" />
                      <p style="margin: 5px 0; font-size: 16px; color: #b91c1c;"><strong>Total Payment: ${totalPayment.toLocaleString()} Ks</strong></p>
                    </div>

                    <div style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 20px; text-align: center;">
                      <h3 style="color: #1d4ed8; margin: 0 0 5px 0; font-size: 16px;">📱 Scan to Pay (KBZ Pay)</h3>
                      <p style="font-size: 14px; color: #1e40af; margin: 0 0 15px 0; font-weight: bold;">Account: Zin Phyo Aung</p>
                      <img src="${directQrImageUrl}" alt="KBZ Pay" style="width: 220px; height: auto; display: block; margin: 0 auto;" />
                    </div>
                  </div>`;

                await fetch("https://api.resend.com/emails", {
                  method: "POST",
                  headers: {
                    "Authorization": `Bearer ${env.RESEND_API_KEY.trim()}`,
                    "Content-Type": "application/json",
                  },
                  body: JSON.stringify({
                    from: "Hotel Booking <onboarding@resend.dev>",
                    to: [finalEmail],
                    subject: `✨ Booking Registered (Total: ${totalPayment.toLocaleString()} Ks)`,
                    html: guestEmailHtml
                  })
                });
              } catch (e) { console.error("Guest Email fail:", e.message); }
            }

            // 2️⃣ Admin (Zin Phyo Aung) ထံသို့ Booking Alert ပို့ခြင်း
            try {
              const adminEmailHtml = `
                <div style="font-family: sans-serif; padding: 25px; max-width: 500px; margin: 0 auto; border: 1px solid #fca5a5; border-radius: 12px; background-color: #fff5f5; color: #333333;">
                  <h2 style="color: #b91c1c; margin: 0 0 10px 0; font-size: 20px; text-align: center;">🚨 New Booking Alert!</h2>
                  <p style="font-size: 14px; text-align: center; color: #4b5563;">ဝဘ်ဆိုက်မှ Booking အသစ်တစ်ခု ဝင်လာပါသဖြင့် ဒေတာဘေ့စ်ထဲသို့ သိမ်းဆည်းပြီးပါပြီ။</p>
                  
                  <table style="width: 100%; border-collapse: collapse; margin-top: 15px; font-size: 14px;">
                    <tr style="background-color: #fee2e2;"><td style="padding: 8px; font-weight: bold; width: 40%;">Guest Name:</td><td style="padding: 8px;">${finalName}</td></tr>
                    <tr><td style="padding: 8px; font-weight: bold;">Guest Email:</td><td style="padding: 8px;">${finalEmail}</td></tr>
                    <tr style="background-color: #fee2e2;"><td style="padding: 8px; font-weight: bold;">Room Type:</td><td style="padding: 8px;">${finalRoom}</td></tr>
                    <tr><td style="padding: 8px; font-weight: bold;">Check-In Date:</td><td style="padding: 8px;">${finalCheckIn}</td></tr>
                    <tr style="background-color: #fee2e2;"><td style="padding: 8px; font-weight: bold;">Total Guests:</td><td style="padding: 8px;">${finalGuestCount} Person(s)</td></tr>
                    <tr><td style="padding: 8px; font-weight: bold;">Total Nights:</td><td style="padding: 8px;">${finalNights} Night(s)</td></tr>
                    <tr style="background-color: #fca5a5; color: #b91c1c; font-weight: bold;"><td style="padding: 8px;">Total Payment:</td><td style="padding: 8px;">${totalPayment.toLocaleString()} Ks</td></tr>
                  </table>
                </div>`;

              await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                  "Authorization": `Bearer ${env.RESEND_API_KEY.trim()}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  from: "Hotel System <onboarding@resend.dev>",
                  to: ["zpa112001@gmail.com"],
                  subject: `🚨 New Booking: ${finalName} - ${totalPayment.toLocaleString()} Ks`,
                  html: adminEmailHtml
                })
              });
            } catch (e) { console.error("Admin Email fail:", e.message); }

          })()
        );
      }

      return new Response(JSON.stringify({ 
        success: true, 
        message: `Booking Success! Total Payment: ${totalPayment.toLocaleString()} Ks` 
      }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });

    } catch (error) {
      return new Response(JSON.stringify({ success: false, error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }
  }
};