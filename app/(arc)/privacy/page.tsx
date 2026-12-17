import type { Metadata } from "next";
import { Contact, LegalPage, UPDATED, legal as s } from "@/components/suaraplan/legal/legal-page";

export const metadata: Metadata = { title: "Privacy policy | SuaraPlan by Govvy" };

export default function PrivacyPage() {
  return <LegalPage other={{ href: "/terms", label: "Terms of service" }} en={<English />} ms={<Malay />} />;
}

function English() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className={s.updated}>Last updated {UPDATED.en}</p>
      <div className={s.brief}>
        <p><b>In short</b></p>
        <ul>
          <li>We check that you are a real resident, then keep who you are apart from what you say.</li>
          <li>Council officers read your feedback and your section. They never see your name, email, phone number or MyKad.</li>
          <li>Your MyKad photo is deleted once it has been reviewed, and within seven days in any case.</li>
          <li>We don&apos;t sell your data, show ads or use tracking cookies.</li>
        </ul>
      </div>

      <h2>Who we are</h2>
      <p>
        SuaraPlan is run by Govvy, an independent team. It is not a service of Majlis Bandaraya Petaling Jaya (MBPJ) or
        any government body. Govvy decides how your personal data is used and is responsible for it under Malaysia&apos;s
        Personal Data Protection Act 2010 (PDPA). Contact us at <Contact />.
      </p>

      <h2>What we collect and why</h2>
      <table className={s.table}>
        <thead><tr><th scope="col">Information</th><th scope="col">Why we need it</th><th scope="col">How long we keep it</th></tr></thead>
        <tbody>
          <tr><td>First name, email address, mobile number and section</td><td>To create your account, sign you in, send verification codes and show the council which section feedback comes from</td><td>Until you ask us to delete your account</td></tr>
          <tr><td>Password</td><td>To sign you in. Amazon Cognito stores it securely. We never store it ourselves.</td><td>Until you change it or delete your account</td></tr>
          <tr><td>A photo of the front of your MyKad</td><td>So a reviewer can confirm a real person is behind the account. Cover your MyKad number and address before taking it.</td><td>Deleted after the review decision, or after seven days if no one reviews it</td></tr>
          <tr><td>Feedback you send: your stance, your comment, the map it is about and your section</td><td>To show the council what residents think, without saying who sent it</td><td>90 days, then deleted automatically</td></tr>
          <tr><td>Questions you ask, typed or spoken</td><td>To find the right map and answer you. We keep only a count of how often each map is asked about, not your words.</td><td>Your words are not stored. The counts hold no personal data.</td></tr>
          <tr><td>Sign-in cookie</td><td>To keep you signed in when you refresh or come back</td><td>30 days, or until you sign out</td></tr>
          <tr><td>Network address, held as a one-way code</td><td>To limit repeated attempts and protect accounts from abuse</td><td>Up to one day</td></tr>
          <tr><td>Error records</td><td>To keep the service working. They never contain your messages, feedback, cookies or account details.</td><td>Seven days</td></tr>
        </tbody>
      </table>

      <h2>What council officers can see</h2>
      <p>
        Officers signed in to the council view see each comment, its stance, the map it is about, the section saved in the
        sender&apos;s account and when it arrived. Before a comment is saved we remove email addresses, MyKad numbers, phone
        numbers and other long numbers from it. We can&apos;t catch everything you might type, so please leave names and
        addresses out of your comments.
      </p>
      <p>
        An authorised reviewer looks at your MyKad photo once to approve your account. The photo is never shown to
        council officers reading feedback and is never sent to an AI model.
      </p>

      <h2>Services that process your data for us</h2>
      <p>We use Amazon Web Services (AWS) to run SuaraPlan. AWS processes data only on our instructions.</p>
      <ul>
        <li><b>Accounts, feedback and photos</b> are stored in the AWS Asia Pacific (Malaysia) Region and encrypted at rest.</li>
        <li><b>Answers and feedback topics</b> come from AI models on Amazon Bedrock. Your question or comment may be processed in another AWS Region to answer it. It is not stored there or used to train models.</li>
        <li><b>Speech</b> is turned into text by your browser&apos;s own speech service, which may be provided by your browser&apos;s maker. If that is unavailable, your audio streams to Amazon Transcribe in Singapore. We never store recordings.</li>
        <li><b>Emails</b> with your codes are sent by Amazon Cognito.</li>
        <li><b>Google sign-in</b> is optional. If you choose it, Google shares your email address and its verification status so we can find or create your resident account. We keep that email with your account and discard the Google tokens after sign-in. We only request access to your email and basic sign-in information.</li>
      </ul>
      <p>We don&apos;t sell or rent personal data, and we don&apos;t share it for advertising.</p>

      <h2>Cookies</h2>
      <p>
        We use one essential cookie to keep you signed in. Council reviewers may also have a cookie that marks a
        trusted device. Google sign-in uses a separate cookie to complete the sign-in in the same browser. It expires after ten minutes. We don&apos;t use analytics, advertising or tracking cookies, so there is nothing to opt out of.
      </p>
      <p>
        If you choose light or dark mode, your browser remembers that choice on your device. It is never sent to us.
      </p>

      <h2>How we protect your data</h2>
      <p>
        All traffic uses HTTPS. Sign-in cookies can&apos;t be read by scripts or sent from other sites. Every request is
        checked on our server for a valid session and the right role. Your identity and your feedback are stored in
        separate places, and no feedback record contains an account ID.
      </p>

      <h2>Your rights</h2>
      <p>Under the PDPA you can ask us to:</p>
      <ul>
        <li>tell you what personal data we hold about you and give you a copy</li>
        <li>correct data that is wrong</li>
        <li>delete your account and stop using your data</li>
      </ul>
      <p>
        Email <Contact /> from the address on your account. We reply within 21 days. Feedback you have already sent
        can&apos;t be traced back to you, so we can&apos;t find or remove a single comment after it is sent. It is deleted
        after 90 days.
      </p>

      <h2>Age</h2>
      <p>SuaraPlan is for people aged 18 and over.</p>

      <h2>Changes</h2>
      <p>
        If we change this policy we will update the date at the top. If a change affects how we use data you have
        already given us, we will tell you by email before it takes effect.
      </p>
    </>
  );
}

function Malay() {
  return (
    <>
      <h1>Dasar privasi</h1>
      <p className={s.updated}>Kemas kini terakhir {UPDATED.ms}</p>
      <div className={s.brief}>
        <p><b>Ringkasnya</b></p>
        <ul>
          <li>Kami menyemak bahawa anda penduduk sebenar, kemudian kami asingkan siapa anda daripada apa yang anda katakan.</li>
          <li>Pegawai majlis membaca maklum balas dan seksyen anda. Mereka tidak sekali-kali melihat nama, e-mel, nombor telefon atau MyKad anda.</li>
          <li>Foto MyKad anda dipadam selepas disemak, dan dalam apa jua keadaan dalam tempoh tujuh hari.</li>
          <li>Kami tidak menjual data anda, tidak memaparkan iklan dan tidak menggunakan kuki penjejakan.</li>
        </ul>
      </div>

      <h2>Siapa kami</h2>
      <p>
        SuaraPlan dikendalikan oleh Govvy, sebuah pasukan bebas. Ia bukan perkhidmatan Majlis Bandaraya Petaling Jaya (MBPJ)
        atau mana-mana badan kerajaan. Govvy menentukan cara data peribadi anda digunakan dan bertanggungjawab ke atasnya di
        bawah Akta Perlindungan Data Peribadi 2010 (PDPA). Hubungi kami di <Contact />.
      </p>

      <h2>Apa yang kami kumpul dan mengapa</h2>
      <table className={s.table}>
        <thead><tr><th scope="col">Maklumat</th><th scope="col">Mengapa kami memerlukannya</th><th scope="col">Berapa lama disimpan</th></tr></thead>
        <tbody>
          <tr><td>Nama pertama, alamat e-mel, nombor telefon bimbit dan seksyen</td><td>Untuk membuat akaun anda, log masuk, menghantar kod pengesahan dan menunjukkan kepada majlis seksyen asal maklum balas</td><td>Sehingga anda meminta kami memadam akaun anda</td></tr>
          <tr><td>Kata laluan</td><td>Untuk log masuk. Amazon Cognito menyimpannya dengan selamat. Kami sendiri tidak menyimpannya.</td><td>Sehingga anda menukarnya atau memadam akaun</td></tr>
          <tr><td>Foto bahagian depan MyKad anda</td><td>Supaya penyemak dapat mengesahkan akaun ini milik orang sebenar. Tutup nombor MyKad dan alamat anda sebelum mengambil foto.</td><td>Dipadam selepas keputusan semakan, atau selepas tujuh hari jika tiada semakan</td></tr>
          <tr><td>Maklum balas yang anda hantar: pendirian, komen, peta berkaitan dan seksyen anda</td><td>Untuk menunjukkan kepada majlis pandangan penduduk tanpa menyatakan siapa penghantarnya</td><td>90 hari, kemudian dipadam secara automatik</td></tr>
          <tr><td>Soalan yang anda tanya, ditaip atau dituturkan</td><td>Untuk mencari peta yang betul dan menjawab anda. Kami hanya menyimpan kiraan kekerapan setiap peta ditanya, bukan kata-kata anda.</td><td>Kata-kata anda tidak disimpan. Kiraan tidak mengandungi data peribadi.</td></tr>
          <tr><td>Kuki log masuk</td><td>Supaya anda kekal log masuk apabila memuat semula atau kembali</td><td>30 hari, atau sehingga anda log keluar</td></tr>
          <tr><td>Alamat rangkaian, disimpan sebagai kod sehala</td><td>Untuk mengehadkan cubaan berulang dan melindungi akaun daripada penyalahgunaan</td><td>Sehingga satu hari</td></tr>
          <tr><td>Rekod ralat</td><td>Untuk memastikan perkhidmatan berfungsi. Rekod ini tidak mengandungi mesej, maklum balas, kuki atau butiran akaun anda.</td><td>Tujuh hari</td></tr>
        </tbody>
      </table>

      <h2>Apa yang pegawai majlis boleh lihat</h2>
      <p>
        Pegawai yang log masuk ke paparan majlis melihat setiap komen, pendiriannya, peta berkaitan, seksyen yang disimpan
        dalam akaun penghantar dan masa ia diterima. Sebelum komen disimpan, kami membuang alamat e-mel, nombor MyKad,
        nombor telefon dan nombor panjang lain daripadanya. Kami tidak dapat mengesan semua yang mungkin anda taip, jadi
        sila jangan masukkan nama atau alamat dalam komen anda.
      </p>
      <p>
        Penyemak yang diberi kuasa melihat foto MyKad anda sekali untuk meluluskan akaun anda. Foto itu tidak sekali-kali
        ditunjukkan kepada pegawai majlis yang membaca maklum balas dan tidak dihantar kepada model AI.
      </p>

      <h2>Perkhidmatan yang memproses data anda bagi pihak kami</h2>
      <p>Kami menggunakan Amazon Web Services (AWS) untuk menjalankan SuaraPlan. AWS memproses data hanya mengikut arahan kami.</p>
      <ul>
        <li><b>Akaun, maklum balas dan foto</b> disimpan di Rantau AWS Asia Pasifik (Malaysia) dan disulitkan semasa disimpan.</li>
        <li><b>Jawapan dan topik maklum balas</b> dihasilkan oleh model AI di Amazon Bedrock. Soalan atau komen anda mungkin diproses di Rantau AWS lain untuk menjawabnya. Ia tidak disimpan di sana atau digunakan untuk melatih model.</li>
        <li><b>Pertuturan</b> ditukar kepada teks oleh perkhidmatan pertuturan pelayar anda sendiri, yang mungkin disediakan oleh pembuat pelayar anda. Jika tidak tersedia, audio anda distrim ke Amazon Transcribe di Singapura. Kami tidak menyimpan rakaman.</li>
        <li><b>E-mel</b> yang mengandungi kod anda dihantar oleh Amazon Cognito.</li>
        <li><b>Log masuk dengan Google</b> ialah pilihan. Jika anda memilihnya, Google berkongsi alamat e-mel dan status pengesahannya supaya kami dapat mencari atau mewujudkan akaun penduduk anda. Kami menyimpan alamat e-mel itu bersama akaun anda dan membuang token Google selepas log masuk. Kami hanya meminta akses kepada e-mel dan maklumat asas log masuk.</li>
      </ul>
      <p>Kami tidak menjual atau menyewakan data peribadi, dan tidak berkongsinya untuk pengiklanan.</p>

      <h2>Kuki</h2>
      <p>
        Kami menggunakan satu kuki penting untuk memastikan anda kekal log masuk. Penyemak majlis mungkin juga mempunyai
        kuki yang menandakan peranti dipercayai. Log masuk dengan Google menggunakan kuki berasingan supaya proses itu selesai dalam pelayar yang sama. Kuki ini tamat tempoh selepas sepuluh minit. Kami tidak menggunakan kuki analitik, pengiklanan atau penjejakan, jadi
        tiada apa yang perlu ditolak.
      </p>
      <p>
        Jika anda memilih mod cerah atau gelap, pelayar anda mengingati pilihan itu pada peranti anda. Pilihan itu tidak
        pernah dihantar kepada kami.
      </p>

      <h2>Cara kami melindungi data anda</h2>
      <p>
        Semua trafik menggunakan HTTPS. Kuki log masuk tidak boleh dibaca oleh skrip atau dihantar dari laman lain. Setiap
        permintaan disemak di pelayan kami untuk sesi yang sah dan peranan yang betul. Identiti dan maklum balas anda
        disimpan di tempat berasingan, dan tiada rekod maklum balas yang mengandungi ID akaun.
      </p>

      <h2>Hak anda</h2>
      <p>Di bawah PDPA anda boleh meminta kami untuk:</p>
      <ul>
        <li>memberitahu data peribadi yang kami simpan tentang anda dan memberikan salinannya</li>
        <li>membetulkan data yang salah</li>
        <li>memadam akaun anda dan berhenti menggunakan data anda</li>
      </ul>
      <p>
        E-mel <Contact /> daripada alamat akaun anda. Kami akan membalas dalam tempoh 21 hari. Maklum balas yang telah
        dihantar tidak boleh dikesan kembali kepada anda, jadi kami tidak dapat mencari atau membuang satu komen selepas
        ia dihantar. Ia dipadam selepas 90 hari.
      </p>

      <h2>Umur</h2>
      <p>SuaraPlan untuk mereka yang berumur 18 tahun ke atas.</p>

      <h2>Perubahan</h2>
      <p>
        Jika kami mengubah dasar ini, kami akan mengemas kini tarikh di atas. Jika perubahan menjejaskan cara kami
        menggunakan data yang telah anda berikan, kami akan memaklumkan anda melalui e-mel sebelum ia berkuat kuasa.
      </p>
      <p>Jika terdapat percanggahan antara versi Bahasa Malaysia dan Bahasa Inggeris, versi Bahasa Inggeris terpakai.</p>
    </>
  );
}
