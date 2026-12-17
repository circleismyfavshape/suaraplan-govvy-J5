import type { Metadata } from "next";
import { Contact, LegalPage, UPDATED, legal as s } from "@/components/suaraplan/legal/legal-page";

export const metadata: Metadata = { title: "Terms of service | SuaraPlan by Govvy" };

export default function TermsPage() {
  return <LegalPage other={{ href: "/privacy", label: "Privacy policy" }} en={<English />} ms={<Malay />} />;
}

function English() {
  return (
    <>
      <h1>Terms of service</h1>
      <p className={s.updated}>Last updated {UPDATED.en}</p>
      <div className={s.brief}>
        <p><b>In short</b></p>
        <ul>
          <li>SuaraPlan helps you read MBPJ&apos;s draft plan and tell the council what you think. It is independent of MBPJ.</li>
          <li>Feedback here is not an official submission to MBPJ.</li>
          <li>AI answers can be wrong. Check the council&apos;s own map and page before relying on one.</li>
          <li>Use your own identity, be respectful and leave other people&apos;s personal details out.</li>
        </ul>
      </div>

      <h2>About these terms</h2>
      <p>
        These terms apply when you use SuaraPlan, run by Govvy. By creating an account or using the site you agree to
        them and to our <a href="/privacy">privacy policy</a>. If you don&apos;t agree, please don&apos;t use SuaraPlan.
      </p>

      <h2>What SuaraPlan is</h2>
      <p>
        SuaraPlan explains MBPJ&apos;s draft local plan for Seksyen 19, 51 and 51A in plain English and Bahasa Malaysia,
        points you to the council&apos;s own map and page, and collects residents&apos; feedback for council officers to read.
      </p>
      <p>
        SuaraPlan is not run by, endorsed by or connected to MBPJ or any government body. MBPJ&apos;s public consultation
        on this plan closed on 27 October 2025. Feedback you send here goes to SuaraPlan&apos;s council view. It is
        not an official objection or submission, and it does not create any legal right or duty for you or the council.
      </p>

      <h2>AI answers</h2>
      <p>
        Answers are written with the help of AI, based on the published plan. They can be incomplete or wrong. Each answer
        names the map and page it relies on, so you can check it. SuaraPlan does not give legal, planning or property
        advice. For decisions about your property, contact MBPJ or a qualified professional.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You must be 18 or over and give true details about yourself.</li>
        <li>Create one account for yourself only, and upload only your own MyKad.</li>
        <li>Keep your password private. Tell us at <Contact /> if you think someone else has used your account.</li>
        <li>MyKad review checks that a real person is behind an account. It does not confirm where you live.</li>
      </ul>

      <h2>Using SuaraPlan fairly</h2>
      <p>When you ask questions or send feedback, don&apos;t:</p>
      <ul>
        <li>include anyone&apos;s name, MyKad number, phone number, address or other personal details, including your own</li>
        <li>post anything threatening, hateful, harassing, obscene or deliberately false</li>
        <li>pretend to be someone else or send feedback on behalf of others without their agreement</li>
        <li>flood the service, use automated tools, or try to get around sign-in, limits or security checks</li>
        <li>try to make the AI produce harmful content or ignore its instructions</li>
      </ul>
      <p>We may remove feedback, limit access or close accounts that break these rules.</p>

      <h2>Your feedback</h2>
      <p>
        You keep any rights you have in what you write. By sending feedback you let us store it, show it to council
        officers without your identity, and include it in summaries and reports for the council, for as long as we keep it
        under our privacy policy.
      </p>

      <h2>The plan and our content</h2>
      <p>
        Maps and text from the draft plan belong to MBPJ and are shown so residents can understand it. The SuaraPlan
        name, design and software belong to Govvy.
      </p>

      <h2>Availability and liability</h2>
      <p>
        We provide SuaraPlan as it is and may change, pause or end it at any time. To the extent the law allows, Govvy is
        not liable for any loss caused by relying on an answer, by the service being unavailable, or by feedback not
        reaching a decision maker. Nothing in these terms limits rights you have under Malaysian consumer law that
        can&apos;t be excluded.
      </p>

      <h2>Ending your account</h2>
      <p>
        You can ask us to delete your account at any time by emailing <Contact />. We may close an account that breaks
        these terms. Feedback already sent stays anonymous and is deleted on its normal schedule.
      </p>

      <h2>Changes and law</h2>
      <p>
        We may update these terms and will change the date at the top when we do. If a change is significant we will
        email you first. These terms are governed by the laws of Malaysia.
      </p>
      <p>Questions about these terms: <Contact />.</p>
    </>
  );
}

function Malay() {
  return (
    <>
      <h1>Terma perkhidmatan</h1>
      <p className={s.updated}>Kemas kini terakhir {UPDATED.ms}</p>
      <div className={s.brief}>
        <p><b>Ringkasnya</b></p>
        <ul>
          <li>SuaraPlan membantu anda membaca draf rancangan MBPJ dan menyampaikan pandangan anda kepada majlis. Ia bebas daripada MBPJ.</li>
          <li>Maklum balas di sini bukan penyerahan rasmi kepada MBPJ.</li>
          <li>Jawapan AI boleh tersilap. Semak peta dan halaman majlis sendiri sebelum bergantung kepadanya.</li>
          <li>Gunakan identiti anda sendiri, bersikap hormat dan jangan masukkan butiran peribadi orang lain.</li>
        </ul>
      </div>

      <h2>Tentang terma ini</h2>
      <p>
        Terma ini terpakai apabila anda menggunakan SuaraPlan, yang dikendalikan oleh Govvy. Dengan membuat akaun atau
        menggunakan laman ini, anda bersetuju dengan terma ini dan <a href="/privacy">dasar privasi</a> kami. Jika anda
        tidak bersetuju, sila jangan gunakan SuaraPlan.
      </p>

      <h2>Apa itu SuaraPlan</h2>
      <p>
        SuaraPlan menerangkan draf rancangan tempatan MBPJ untuk Seksyen 19, 51 dan 51A dalam Bahasa Malaysia dan Bahasa
        Inggeris yang mudah, menunjukkan peta dan halaman majlis sendiri, dan mengumpul maklum balas penduduk untuk dibaca
        oleh pegawai majlis.
      </p>
      <p>
        SuaraPlan tidak dikendalikan, disokong atau dikaitkan dengan MBPJ atau mana-mana badan kerajaan. Konsultasi awam
        MBPJ bagi rancangan ini ditutup pada 27 Oktober 2025. Maklum balas yang anda hantar di sini pergi ke paparan majlis
        SuaraPlan. Ia bukan bantahan atau penyerahan rasmi, dan tidak mewujudkan sebarang hak atau kewajipan undang-undang
        bagi anda atau majlis.
      </p>

      <h2>Jawapan AI</h2>
      <p>
        Jawapan ditulis dengan bantuan AI, berdasarkan rancangan yang diterbitkan. Ia mungkin tidak lengkap atau salah.
        Setiap jawapan menyatakan peta dan halaman yang dirujuk, supaya anda boleh menyemaknya. SuaraPlan tidak memberi
        nasihat undang-undang, perancangan atau hartanah. Untuk keputusan berkaitan hartanah anda, hubungi MBPJ atau
        profesional yang bertauliah.
      </p>

      <h2>Akaun anda</h2>
      <ul>
        <li>Anda mesti berumur 18 tahun ke atas dan memberikan butiran yang benar tentang diri anda.</li>
        <li>Buat satu akaun untuk diri anda sahaja, dan muat naik MyKad anda sendiri sahaja.</li>
        <li>Rahsiakan kata laluan anda. Beritahu kami di <Contact /> jika anda fikir orang lain telah menggunakan akaun anda.</li>
        <li>Semakan MyKad menyemak bahawa akaun dimiliki orang sebenar. Ia tidak mengesahkan tempat tinggal anda.</li>
      </ul>

      <h2>Menggunakan SuaraPlan dengan adil</h2>
      <p>Apabila bertanya soalan atau menghantar maklum balas, jangan:</p>
      <ul>
        <li>masukkan nama, nombor MyKad, nombor telefon, alamat atau butiran peribadi lain sesiapa, termasuk anda sendiri</li>
        <li>menyiarkan apa-apa yang mengugut, membenci, mengganggu, lucah atau sengaja palsu</li>
        <li>menyamar sebagai orang lain atau menghantar maklum balas bagi pihak orang lain tanpa persetujuan mereka</li>
        <li>membanjiri perkhidmatan, menggunakan alat automatik, atau cuba memintas log masuk, had atau semakan keselamatan</li>
        <li>cuba membuat AI menghasilkan kandungan berbahaya atau mengabaikan arahannya</li>
      </ul>
      <p>Kami boleh membuang maklum balas, mengehadkan akses atau menutup akaun yang melanggar peraturan ini.</p>

      <h2>Maklum balas anda</h2>
      <p>
        Anda mengekalkan apa-apa hak yang anda miliki terhadap tulisan anda. Dengan menghantar maklum balas, anda
        membenarkan kami menyimpannya, menunjukkannya kepada pegawai majlis tanpa identiti anda, dan memasukkannya ke dalam
        ringkasan dan laporan untuk majlis, selama kami menyimpannya di bawah dasar privasi kami.
      </p>

      <h2>Rancangan dan kandungan kami</h2>
      <p>
        Peta dan teks daripada draf rancangan adalah milik MBPJ dan dipaparkan supaya penduduk dapat memahaminya. Nama,
        reka bentuk dan perisian SuaraPlan adalah milik Govvy.
      </p>

      <h2>Ketersediaan dan liabiliti</h2>
      <p>
        Kami menyediakan SuaraPlan seadanya dan boleh mengubah, menggantung atau menamatkannya pada bila-bila masa. Setakat
        yang dibenarkan oleh undang-undang, Govvy tidak bertanggungjawab atas sebarang kerugian akibat bergantung pada
        jawapan, perkhidmatan tidak tersedia, atau maklum balas tidak sampai kepada pembuat keputusan. Tiada apa-apa dalam
        terma ini mengehadkan hak anda di bawah undang-undang pengguna Malaysia yang tidak boleh dikecualikan.
      </p>

      <h2>Menamatkan akaun anda</h2>
      <p>
        Anda boleh meminta kami memadam akaun anda pada bila-bila masa dengan menghantar e-mel ke <Contact />. Kami boleh
        menutup akaun yang melanggar terma ini. Maklum balas yang telah dihantar kekal tanpa nama dan dipadam mengikut
        jadual biasanya.
      </p>

      <h2>Perubahan dan undang-undang</h2>
      <p>
        Kami boleh mengemas kini terma ini dan akan menukar tarikh di atas apabila berbuat demikian. Jika perubahan itu
        ketara, kami akan menghantar e-mel kepada anda terlebih dahulu. Terma ini ditadbir oleh undang-undang Malaysia.
      </p>
      <p>Soalan tentang terma ini: <Contact />.</p>
      <p>Jika terdapat percanggahan antara versi Bahasa Malaysia dan Bahasa Inggeris, versi Bahasa Inggeris terpakai.</p>
    </>
  );
}
