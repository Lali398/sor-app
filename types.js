/* ============================================================
   SÖRAPP – italtípusok és értékelési szempontok (window.SorTypes)
   Itt bővíthető a lista: új típus = egy új sor a megfelelő csoportban.
   A ui.js után töltődik be, tőle kapja a poharakat.
   ============================================================ */
window.SorTypes = (() => {
    'use strict';

    // ============================================================
    // SZEMPONTOK
    // ============================================================

    // Minden italnál ugyanaz. Az első három a gyors értékelés
    const BASE = [
        { field: 'look', label: 'Külalak', hint: 'Szín, tisztaság, hab vagy tálalás' },
        { field: 'smell', label: 'Illat', hint: 'Mennyire kellemes és gazdag' },
        { field: 'taste', label: 'Íz', hint: 'Mennyire ízlik, összeérnek-e az ízek' },
        { field: 'mouthfeel', label: 'Korty', hint: 'Testesség, szénsav, milyen a szádban' },
        { field: 'overall', label: 'Összhatás', hint: 'Kérnél-e még egyet belőle' }
    ];

    /* A hasonló típusok közös szempontsort kapnak:
       aspects: a pontba beleszámító saját szempontok [név, magyarázat]
       profile: ízprofil 0–5, csak leírás · aromas: koppintható ízjegyek */
    const AFTERTASTE = ['Lecsengés', 'Jólesik-e, ami a szádban marad'];
    const SMOOTHNESS = ['Simaság', 'Melegít, de nem mar'];
    const family = (aspects, profile, aromas) => ({
        aspects,
        profile: profile.split(' '),
        aromas: aromas.split(', ')
    });
    const FAMILIES = {
        // --- sörök ---
        lager: family(
            [
                ['Tisztaság', 'Kerek íz, zavaró mellékíz nélkül'],
                ['Ropogósság', 'Élénk szénsav, száraz vég'],
                ['Frissítő hatás', 'Kívánod-e a következő kortyot']
            ],
            'Keserű Édes Malátás Testes',
            'kenyér, maláta, méz, füves, virágos, citrus'
        ),
        barna: family(
            [
                ['Malátagazdagság', 'Kenyérhéj, karamell, enyhe pörkölés'],
                ['Lágyság', 'Kerek és sima, nem kesernyés'],
                ['Könnyű ihatóság', 'Testes, mégsem telít el']
            ],
            'Malátás Édes Pörkölt Testes',
            'kenyérhéj, karamell, dió, étcsoki, mazsola, kávé'
        ),
        ipa: family(
            [
                ['Komlóaroma', 'Friss citrus, trópusi gyümölcs vagy fenyő'],
                ['Keserűség egyensúlya', 'Lehet erős, de ne karcoljon'],
                AFTERTASTE
            ],
            'Keserű Gyümölcsös Édes Testes',
            'grapefruit, mangó, maracuja, fenyő, gyanta, barack'
        ),
        hazy: family(
            [
                ['Komlóaroma', 'Lédús, trópusi, friss'],
                ['Lágyság', 'Selymes, telt korty'],
                ['Lédússág', 'Mintha gyümölcslé lenne, de sör marad']
            ],
            'Gyümölcsös Édes Keserű Testes',
            'mangó, ananász, barack, narancs, maracuja, kókusz'
        ),
        ale: family(
            [
                ['Malátagazdagság', 'Karamell, keksz, pirított kenyér'],
                ['Egyensúly', 'A maláta és a komló is érződik'],
                AFTERTASTE
            ],
            'Malátás Édes Keserű Testes',
            'karamell, keksz, dió, toffee, aszalt gyümölcs, fűszeres'
        ),
        buza: family(
            [
                ['Élesztős aroma', 'Banán és szegfűszeg egyensúlyban'],
                ['Krémesség', 'Sűrű hab, selymes korty'],
                ['Frissesség', 'Könnyű marad, nem telít el']
            ],
            'Fűszeres Gyümölcsös Édes Testes',
            'banán, szegfűszeg, narancshéj, koriander, vanília, kenyér'
        ),
        stout: family(
            [
                ['Pörköltség', 'Kávé és kakaó, de nem égett'],
                ['Krémesség', 'Selymes korty, tartós hab'],
                ['Édesség egyensúlya', 'Nem ragacsos, de nem is üres']
            ],
            'Pörkölt Édes Keserű Testes',
            'kávé, étcsoki, karamell, vanília, füst, dió, aszalt gyümölcs'
        ),
        eros: family(
            [
                ['Mélység', 'Rétegről rétegre új íz jön elő'],
                ['Alkohol elrejtése', 'Melegít, de nem szúr'],
                ['Édesség egyensúlya', 'Nem ragacsos, de nem is üres']
            ],
            'Édes Malátás Erős Testes',
            'aszalt gyümölcs, karamell, hordó, vanília, mazsola, étcsoki'
        ),
        belga: family(
            [
                ['Élesztős aroma', 'Fűszeres, gyümölcsös, összetett'],
                ['Alkohol elrejtése', 'Melegít, de nem szúr'],
                ['Lecsengés', 'Száraz, hosszú, kívánja a következőt']
            ],
            'Fűszeres Gyümölcsös Édes Erős',
            'szegfűszeg, bors, banán, kandiscukor, mazsola, narancshéj'
        ),
        sour: family(
            [
                ['Savasság minősége', 'Élénk és tiszta, nem ecetes'],
                ['Gyümölcsösség', 'Valódi gyümölcs, nem szörp'],
                ['Frissesség', 'Száraz, üdítő vég']
            ],
            'Savanyú Gyümölcsös Édes Sós',
            'citrom, meggy, málna, ribizli, szőlő, joghurt, só'
        ),
        vad: family(
            [
                ['Összetettség', 'Istálló, bőr, gyümölcs, hordó együtt'],
                ['Savasság minősége', 'Élénk, de nem ecetes'],
                AFTERTASTE
            ],
            'Savanyú Földes Gyümölcsös Száraz',
            'széna, bőr, hordó, meggy, citrom, zöldalma'
        ),
        gyumolcsos: family(
            [
                ['Gyümölcs íze', 'Természetes, felismerhető'],
                ['Egyensúly a sörrel', 'Érződik alatta a sör is'],
                ['Édesség mértéke', 'Nem csap át üdítőbe']
            ],
            'Gyümölcsös Édes Savanyú Testes',
            'meggy, málna, barack, mangó, áfonya, citrom'
        ),
        kulonleges: family(
            [
                ['A különlegesség íze', 'Érződik, de nem nyomja el a sört'],
                ['Egyensúly', 'Semmi nem lóg ki belőle'],
                ['Eredetiség', 'Van saját karaktere']
            ],
            'Fűszeres Édes Keserű Testes',
            'méz, füst, gyömbér, chili, fahéj, kókusz'
        ),
        mentes: family(
            [
                ['Sörösség', 'Olyan, mint egy igazi sör'],
                ['Tisztaság', 'Nem mustos vagy vizes'],
                ['Frissítő hatás', 'Kívánod-e a következő kortyot']
            ],
            'Malátás Keserű Édes Testes',
            'maláta, kenyér, citrus, komló, méz'
        ),

        // --- koktélok ---
        koktel: family(
            [
                ['Egyensúly', 'Az édes, a savanyú és az erős aránya'],
                ['Alapszesz', 'Érződik, de nem nyom el mindent'],
                ['Tálalás', 'Pohár, jég, díszítés']
            ],
            'Édes Savanyú Keserű Erős',
            'citrus, menta, bogyós, trópusi, fűszeres, kávé'
        ),
        eroskoktel: family(
            [
                ['Karakter', 'Az alapszesz viszi a prímet'],
                ['Keserűség egyensúlya', 'Az édességgel együtt kerek'],
                ['Hígítás', 'Jól hűtött, mégsem vizes']
            ],
            'Erős Keserű Édes Fűszeres',
            'narancshéj, gyógynövény, tölgy, meggy, vanília, boróka'
        ),
        kremes: family(
            [
                ['Krémesség', 'Selymes, nem nehéz'],
                ['Édesség egyensúlya', 'Nem ragacsos'],
                ['Tálalás', 'Pohár, hab, díszítés']
            ],
            'Édes Krémes Gyümölcsös Erős',
            'kókusz, ananász, kávé, csoki, vanília, tejszín'
        ),
        long: family(
            [
                ['Arány', 'A szesz és az üdítő összhangja'],
                ['Frissítő hatás', 'Hideg, buborékos, könnyen fogy'],
                ['Alapszesz', 'Érződik, de nem szúr']
            ],
            'Édes Savanyú Keserű Erős',
            'lime, citrom, uborka, gyömbér, menta, narancs'
        ),
        mocktail: family(
            [
                ['Egyensúly', 'Édes és savanyú összhangban'],
                ['Összetettség', 'Több, mint egy üdítő'],
                ['Tálalás', 'Pohár, jég, díszítés']
            ],
            'Édes Savanyú Gyümölcsös Fűszeres',
            'citrus, menta, bogyós, trópusi, gyömbér, bodza'
        ),

        // --- borok ---
        vorosbor: family(
            [
                ['Test és tannin', 'Van súlya, de nem húzza össze a szádat'],
                ['Savak', 'Élénkek, de nem bántók'],
                ['Lecsengés', 'Meddig marad veled az íze']
            ],
            'Tanninos Savas Édes Testes',
            'meggy, szeder, szilva, bors, hordó, csoki, bőr'
        ),
        feherbor: family(
            [
                ['Savak', 'Frissek, de nem bántók'],
                ['Gyümölcsösség', 'Tiszta, felismerhető ízek'],
                ['Lecsengés', 'Meddig marad veled az íze']
            ],
            'Savas Gyümölcsös Édes Testes',
            'zöldalma, barack, citrus, virágos, ásványos, bodza, méz'
        ),
        edesbor: family(
            [
                ['Édesség és sav', 'A sav megtartja az édességet'],
                ['Mélység', 'Rétegről rétegre új íz jön elő'],
                ['Lecsengés', 'Meddig marad veled az íze']
            ],
            'Édes Savas Gyümölcsös Testes',
            'méz, sárgabarack, mazsola, dió, birs, karamell'
        ),
        froccs: family(
            [
                ['Arány', 'A bor és a szóda összhangja'],
                ['Frissítő hatás', 'Hideg, buborékos, szomjoltó'],
                ['A bor íze', 'Szódával is megmarad']
            ],
            'Savas Édes Gyümölcsös Szénsavas',
            'szőlő, citrus, zöldalma, bodza, eper'
        ),
        forralt: family(
            [
                ['Fűszerezés', 'Fahéj és szegfűszeg, mértékkel'],
                ['Édesség mértéke', 'Nem szirupos'],
                ['Az alap íze', 'Az ital is érződik, nem csak a fűszer']
            ],
            'Fűszeres Édes Savanyú Erős',
            'fahéj, szegfűszeg, narancs, csillagánizs, vanília, alma'
        ),
        pezsgo: family(
            [
                ['Buborékok', 'Aprók és tartósak, nem szúrnak'],
                ['Frissesség', 'Élénk savak, tiszta íz'],
                ['Lecsengés', 'Meddig marad veled az íze']
            ],
            'Édes Savas Gyümölcsös Testes',
            'zöldalma, körte, citrus, briós, mandula, virágos'
        ),

        // --- röviditalok ---
        palinka: family(
            [
                ['Gyümölcs tisztasága', 'Felismered, miből készült'],
                SMOOTHNESS,
                ['Lecsengés', 'A gyümölcs marad meg, nem a szesz']
            ],
            'Gyümölcsös Édes Fűszeres Erős',
            'szilva, barack, körte, alma, magház, hordó'
        ),
        whisky: family(
            [
                ['Illatgazdagság', 'Mennyi minden bújik meg benne'],
                SMOOTHNESS,
                ['Lecsengés', 'Hosszú és kellemes utóíz']
            ],
            'Füstös Édes Fűszeres Erős',
            'vanília, karamell, tölgy, méz, mazsola, bors, alma'
        ),
        tozeges: family(
            [
                ['Füstösség', 'Erős lehet, de más íz is átjön rajta'],
                ['Mélység', 'Tenger, só, gyógynövény, édesség'],
                ['Lecsengés', 'Hosszú és kellemes utóíz']
            ],
            'Füstös Sós Édes Erős',
            'tőzegfüst, tengeri só, jód, citrom, vanília, hamu'
        ),
        gin: family(
            [
                ['Fűszeresség', 'A boróka és a többi növény összhangja'],
                ['Simaság', 'Tisztán is jólesik'],
                ['Tonikkal', 'Keverve is megmarad a karaktere']
            ],
            'Borókás Citrusos Fűszeres Erős',
            'boróka, citrushéj, koriander, uborka, levendula, bors'
        ),
        vodka: family(
            [
                ['Tisztaság', 'Nincs szúrós, vegyszeres szag'],
                ['Simaság', 'Könnyen csúszik, nem mar'],
                ['Lecsengés', 'Rövid és tiszta']
            ],
            'Édes Gabonás Krémes Erős',
            'gabona, vanília, ásványos, bors, citrus'
        ),
        rum: family(
            [['Érleltség', 'Hordó, vanília, mélység'], ['Édesség egyensúlya', 'Gazdag, de nem szirupos'], SMOOTHNESS],
            'Édes Fűszeres Gyümölcsös Erős',
            'melasz, vanília, banán, kókusz, tölgy, karamell'
        ),
        tequila: family(
            [['Agávé íze', 'Zöld, földes, felismerhető'], SMOOTHNESS, ['Lecsengés', 'Borsos, tiszta utóíz']],
            'Növényes Füstös Édes Erős',
            'agávé, citrus, bors, füst, vanília, zöldfű'
        ),
        brandy: family(
            [
                ['Illatgazdagság', 'Aszalt gyümölcs, virág, hordó'],
                ['Kerekség', 'Bársonyos, sehol nem szúr'],
                ['Lecsengés', 'Hosszú és kellemes utóíz']
            ],
            'Gyümölcsös Édes Fűszeres Erős',
            'mazsola, vanília, tölgy, narancshéj, dió, alma'
        ),
        likor: family(
            [
                ['Ízhűség', 'Az az íz, amit a címke ígér'],
                ['Édesség egyensúlya', 'Nem ragacsos'],
                ['Sűrűség', 'Bársonyos, nem híg']
            ],
            'Édes Keserű Gyümölcsös Erős',
            'kávé, narancs, meggy, mandula, tejszín, vanília, kókusz'
        ),
        keseru: family(
            [
                ['Gyógynövények', 'Összetett, de nem gyógyszeres'],
                ['Keserűség egyensúlya', 'Erős lehet, de kerek'],
                AFTERTASTE
            ],
            'Keserű Édes Fűszeres Erős',
            'gyógynövény, narancshéj, ánizs, menta, gyömbér, édesgyökér'
        ),
        anizs: family(
            [
                ['Ánizs íze', 'Tiszta, nem tolakodó'],
                ['Vízzel, jéggel', 'Szépen opálosodik, kinyílik az íze'],
                SMOOTHNESS
            ],
            'Ánizsos Édes Gyógynövényes Erős',
            'ánizs, édeskömény, menta, üröm, citromfű'
        ),
        vermut: family(
            [
                ['Gyógynövények', 'Összetett, de nem gyógyszeres'],
                ['Keserűség egyensúlya', 'Az édességgel együtt kerek'],
                ['Frissesség', 'Jéggel, magában is jólesik']
            ],
            'Édes Keserű Fűszeres Testes',
            'üröm, narancshéj, szegfűszeg, vanília, fahéj'
        ),
        rizs: family(
            [['Tisztaság', 'Sima, mellékíz nélkül'], ['Finomság', 'Lágy illat, halk ízek'], AFTERTASTE],
            'Édes Umamis Savas Erős',
            'rizs, körte, dinnye, virágos, gomba, szilva'
        ),

        // --- könnyű, erjesztett ---
        cider: family(
            [
                ['Gyümölcs íze', 'Friss alma vagy körte, nem aroma'],
                ['Édes-savas egyensúly', 'Egyik sem nyomja el a másikat'],
                ['Frissítő hatás', 'Kívánod-e a következő kortyot']
            ],
            'Édes Savanyú Gyümölcsös Száraz',
            'zöldalma, körte, méz, citrus, bogyós, hordó'
        ),
        mez: family(
            [['Méz karaktere', 'Érződik, milyen mézből készült'], ['Édesség egyensúlya', 'Nem ragacsos'], AFTERTASTE],
            'Édes Virágos Savas Erős',
            'akácméz, virágos, fűszeres, hordó, bogyós'
        ),
        seltzer: family(
            [
                ['Természetes íz', 'Nem műízű'],
                ['Alkohol elrejtése', 'Nem szúr ki belőle a szesz'],
                ['Frissítő hatás', 'Hideg, buborékos, könnyen fogy']
            ],
            'Édes Savanyú Gyümölcsös Szénsavas',
            'citrom, lime, bogyós, mangó, grapefruit'
        ),

        // --- alkoholmentes ---
        kave: family(
            [['Pörkölés', 'Gazdag, de nem égett'], ['Savasság', 'Élénk, nem savanyú'], AFTERTASTE],
            'Keserű Savas Édes Testes',
            'csoki, dió, karamell, bogyós, citrus, virágos'
        ),
        tejeskave: family(
            [
                ['Tejhab', 'Selymes, apró buborékos'],
                ['Kávé és tej aránya', 'Átjön a kávé íze'],
                ['Hőfok', 'Nem forrázott, nem langyos']
            ],
            'Édes Keserű Krémes Testes',
            'csoki, dió, karamell, vanília, zab, fahéj'
        ),
        tea: family(
            [['Aroma', 'Gazdag, tiszta illat'], ['Áztatás', 'Nem lett keserű vagy vizes'], AFTERTASTE],
            'Fanyar Édes Virágos Testes',
            'virágos, füves, citrus, bogyós, méz, fűszeres'
        ),
        udito: family(
            [
                ['Természetes íz', 'Nem műízű'],
                ['Édesség mértéke', 'Nem ragad össze tőle a szád'],
                ['Frissítő hatás', 'Oltja a szomjat']
            ],
            'Édes Savanyú Gyümölcsös Szénsavas',
            'citrom, narancs, alma, bodza, gyömbér, málna'
        ),
        le: family(
            [
                ['Gyümölcs íze', 'Mintha most facsarták volna'],
                ['Édes-savas egyensúly', 'Egyik sem nyomja el a másikat'],
                ['Állag', 'Nem vizes, nem túl sűrű']
            ],
            'Édes Savanyú Gyümölcsös Rostos',
            'narancs, alma, bogyós, trópusi, répa, gyömbér'
        ),
        fermentalt: family(
            [
                ['Savasság', 'Élénk, nem ecetes'],
                ['Ízesítés', 'Természetes, jól illik hozzá'],
                ['Buborékok', 'Élénkek, de nem marók']
            ],
            'Savanyú Édes Gyümölcsös Szénsavas',
            'gyömbér, bogyós, citrom, tea, kenyér, alma'
        ),
        energia: family(
            [
                ['Utóíz', 'Nem marad fanyar vagy műízű'],
                ['Édesség mértéke', 'Nem szirupos'],
                ['Szénsav', 'Élénk, de nem maró']
            ],
            'Édes Savanyú Gyümölcsös Szénsavas',
            'gumicukor, trópusi, citrus, bogyós, cukormentes'
        ),
        viz: family(
            [
                ['Tisztaság', 'Nincs mellékíze'],
                ['Lágyság', 'Kellemes, nem kemény korty'],
                ['Frissítő hatás', 'Oltja a szomjat']
            ],
            'Ásványos Sós Édes Szénsavas',
            'semleges, ásványos, citrus, uborka, menta'
        ),
        csoki: family(
            [
                ['Csoki íze', 'Igazi kakaó, nem cukros por'],
                ['Krémesség', 'Sűrű, selymes'],
                ['Édesség mértéke', 'Nem tömény']
            ],
            'Édes Keserű Krémes Testes',
            'étcsoki, tejcsoki, vanília, fahéj, chili, tejszín'
        ),
        tejes: family(
            [
                ['Állag', 'Selymes, nem csomós'],
                ['Ízhűség', 'Az az íz, amit ígér'],
                ['Édesség mértéke', 'Nem tömény']
            ],
            'Édes Savanyú Krémes Gyümölcsös',
            'vanília, csoki, eper, banán, zab, joghurt'
        ),
        egyeb: family(
            [['Egyensúly', 'Semmi nem lóg ki belőle'], ['Eredetiség', 'Van saját karaktere'], AFTERTASTE],
            'Édes Savanyú Keserű Erős',
            'gyümölcs, fűszer, gyógynövény, virágos, csoki'
        )
    };

    // ============================================================
    // TÍPUSOK
    // ============================================================

    /* [csoport, főkategória, { típusok }]
       A főkategória az, ami szerint a statisztika és az eredmények az italokat számolják (sörnél a pohár alapja);
       „0 ” az elején: alkoholmentes csoport.
       Egy típus sora: szempontsor | szín | pohár | keresőszavak és ismert márkák
       A pohár elhagyható, ilyenkor a főkategóriáé. Utána „/” jellel a díszítés állhat (ui.js, EXTRAS), „/-”: semmi */
    const GROUPS = {
        beer: [
            [
                'Világos lager',
                'Lager',
                {
                    Lager: 'lager|#ffb81c||világos dreher soproni borsodi arany ászok gold heineken stella artois tuborg carlsberg kőbányai steffl löwenbräu lowenbrau becks budweiser staropramen gösser gosser peroni miller san miguel estrella carling amstel zlaty bazant aranyászok hb hofbrau csíki ciuc ursus rákóczi ottakringer zipfer stiegl grolsch bud holsten bavaria',
                    Pilseni:
                        'lager|#f7c62f||pils pilsner urquell cseh pilseni pilzeni gambrinus krusovice bernard budvar budejovicky bitburger warsteiner jever radeberger',
                    Helles: 'lager|#f9cf52||müncheni hell bajor augustiner tegernseer',
                    'Szűretlen lager': 'lager|#eeb73a||keller kellerbier zwickl szuretlen',
                    'Export lager': 'lager|#f3bd35||dortmundi',
                    Kölsch: 'lager|#f8d257||kölni',
                    'Rizses lager': 'lager|#fbdc6b||japán asahi sapporo kirin rizs',
                    'Mexikói lager': 'lager|#fbd34a||corona kukorica sol modelo',
                    'Kaliforniai gőzsör': 'lager|#d98a35||steam common california anchor',
                    'Light sör': 'lager|#fbe07e||kalóriaszegény könnyű'
                }
            ],
            [
                'Félbarna, barna lager és bak',
                'Ale',
                {
                    Märzen: 'barna|#d9822b||oktoberfest fesztiválsör marzen',
                    'Bécsi lager': 'barna|#c8662a||vienna félbarna',
                    Dunkel: 'barna|#6b2f16||müncheni barna cseh kozel krusovice cerne',
                    Schwarzbier: 'barna|#3a1a10||fekete lager',
                    'Barna sör': 'barna|#74351a||magyar barna dreher bak soproni démon demon',
                    Rozssör: 'barna|#9a4f22||roggenbier rozs',
                    Malátaital: 'mentes|#5f2a14||malzbier vitamalz maláta karamalz',
                    Bock: 'eros|#8a3d18||bak baksör dreher bak',
                    Doppelbock: 'eros|#5e2a14||duplabak',
                    Eisbock: 'eros|#4c2012||jégbak'
                }
            ],
            [
                'IPA és pale ale',
                'IPA',
                {
                    IPA: 'ipa|#ee7a12||india pale ale american amerikai punk brewdog lagunitas ipa',
                    NEIPA: 'hazy|#f5a93b||hazy new england lédús neipa dipa monyo mad scientist',
                    'West Coast IPA': 'ipa|#f08a1d||nyugati parti',
                    'Session IPA': 'ipa|#f6a236||könnyű',
                    'Dupla IPA': 'ipa|#e5680f||dipa imperial double',
                    'Tripla IPA': 'ipa|#d4540e||tipa triple',
                    'Black IPA': 'ipa|#4a2012||fekete cda',
                    'Fehér IPA': 'ipa|#f7c765||white búza',
                    'Milkshake IPA': 'hazy|#f7b77a||laktóz',
                    'Brut IPA': 'ipa|#f8cd5a||száraz',
                    'Cold IPA': 'ipa|#f6b52f||hideg ipl',
                    'Angol IPA': 'ipa|#c9641c||english',
                    'Pale ale': 'ipa|#f0932a||apa american világos ale sierra nevada',
                    'Kveik ale': 'ipa|#f3a13a||norvég élesztő',
                    'Vörös IPA': 'ipa|#b33c1a||red rye rozs'
                }
            ],
            [
                'Ale',
                'Ale',
                {
                    Ale: 'ale|#b84c14||felsőerjesztésű',
                    'Vörös ale': 'ale|#a8341a||red ír irish kilkenny',
                    'Amber ale': 'ale|#c25a18||borostyán',
                    'Barna ale': 'ale|#7a3a18||brown newcastle',
                    'Blonde ale': 'ale|#f4be45||szőke golden',
                    'Cream ale': 'ale|#f7cf62||krémes',
                    Bitter: 'ale|#c06a24||esb angol best london pride fullers',
                    Altbier: 'ale|#8f4218||düsseldorfi',
                    'Skót ale': 'ale|#7d3317||scotch wee heavy',
                    'Old ale': 'eros|#69300f||érlelt',
                    Barleywine: 'eros|#8c3b14||árpabor'
                }
            ],
            [
                'Búza',
                'Búza',
                {
                    Búza: 'buza|#f6cf4d||búzasör hefeweizen weissbier paulaner erdinger franziskaner edelweiss schneider weisse benediktiner',
                    Witbier: 'buza|#f9e08a||belga fehér hoegaarden blanche',
                    Kristallweizen: 'buza|#f8d455||szűrt',
                    'Barna búza': 'buza|#8f4a1f||dunkelweizen dunkel',
                    Weizenbock: 'eros|#a4551f||búzabak',
                    'Amerikai búza': 'buza|#f5c94a||american wheat'
                }
            ],
            [
                'Stout és porter',
                'Stout',
                {
                    Stout: 'stout|#5a2814||murphys',
                    'Dry stout': 'stout|#43200f||ír irish guinness száraz',
                    Porter: 'stout|#6a3018',
                    'Balti porter': 'eros|#57250f||baltic',
                    'Milk stout': 'stout|#66331c||tejes sweet laktóz',
                    'Zabos stout': 'stout|#5d2d18||oatmeal zab',
                    'Kávés stout': 'stout|#47200f||coffee kávé',
                    'Imperial stout': 'eros|#3b1a0e||ris orosz russian',
                    'Pastry stout': 'eros|#54281a||desszert sütemény',
                    'Hordóérlelt stout': 'eros|#46200f||barrel aged ba bourbon'
                }
            ],
            [
                'Belga és apátsági',
                'Ale',
                {
                    'Belga szőke': 'belga|#f5bb3c||blonde leffe grimbergen abbey affligem',
                    Dubbel: 'belga|#80391a||barna belga',
                    Tripel: 'belga|#f0ab35||karmeliet westmalle',
                    Quadrupel: 'eros|#6a2c14||quad westvleteren bernardus',
                    'Belga erős világos': 'belga|#f6c44c||duvel strong golden',
                    'Trappista sör': 'belga|#99491c||chimay orval rochefort apátsági westmalle la trappe',
                    Saison: 'belga|#f3b647||farmhouse paraszt'
                }
            ],
            [
                'Sour és vad erjesztésű',
                'Gyümölcsös',
                {
                    Sour: 'sour|#e8608f||savanyú',
                    Gose: 'sour|#f2b56b||sós lipcsei',
                    'Berliner Weisse': 'sour|#f6cf6e||berlini',
                    'Gyümölcsös sour': 'sour|#d9447a||fruited',
                    'Smoothie sour': 'sour|#e0547c||sűrű pastry',
                    Lambic: 'vad|#dd9a3f||cantillon spontán',
                    Gueuze: 'vad|#e2a644||geuze',
                    'Flamand vörös': 'vad|#93261f||flanders rodenbach oud bruin',
                    'Vadélesztős sör': 'vad|#d58d3a||brett brettanomyces wild'
                }
            ],
            [
                'Gyümölcsös és különleges',
                'Gyümölcsös',
                {
                    Gyümölcsös: 'gyumolcsos|#cf2342||gyümölcssör fruit málnás barackos',
                    Meggysör: 'gyumolcsos|#a8152f||kriek meggyes belga',
                    Radler: 'gyumolcsos|#f8d24a||citromos shandy grapefruitos szűzlány',
                    'Mézes sör': 'kulonleges|#eda52c||honey méz',
                    'Füstölt sör': 'kulonleges|#8a4220||rauchbier füstös bambergi',
                    'Fűszeres sör': 'kulonleges|#b9602a||chili gyömbér tök pumpkin karácsonyi',
                    'Tequilás sör': 'kulonleges|#f7d24f||desperados tequila ízesített',
                    'Csokis sör': 'kulonleges|#4d2312||kakaós chocolate',
                    'Hordóérlelt sör': 'eros|#97481c||barrel aged',
                    'Gluténmentes sör': 'lager|#f5c23c||gluten free',
                    'Házi sör': 'kulonleges|#dd8a26||saját főzés homebrew kézműves craft',
                    'Alkoholmentes sör': 'mentes|#fbd25c||0,0 mentes nulla alkoholmentes free zero',
                    'Alkoholmentes IPA': 'mentes|#f3a545||0,0 mentes',
                    'Alkoholmentes gyümölcsös': 'gyumolcsos|#ef7f8d||0,0 mentes radler',
                    'Egyéb sör': 'kulonleges|#e09a2b||más ismeretlen kézműves craft'
                }
            ]
        ],
        drink: [
            [
                'Koktél',
                'Koktél',
                {
                    Koktél: 'koktel|#ff6a4d||cocktail kevert coctail',
                    Mojito: 'koktel|#cfe6a0|high|menta rum lime mohito',
                    Margarita: 'koktel|#dbe58a||tequila lime',
                    Daiquiri: 'koktel|#f2e2a4||rum lime eper daikiri epres',
                    'Whisky Sour': 'koktel|#eeb04a|tumb|citrom bourbon amaretto sour whiskey savanyú penicillin',
                    Cosmopolitan: 'koktel|#f0527c||cosmo áfonya vodka kozmopolitan',
                    Caipirinha: 'koktel|#d5e79a|tumb|cachaca lime brazil',
                    Paloma: 'koktel|#ff9d8a|high|grapefruit tequila',
                    'Bloody Mary': 'koktel|#c9301f|high/-|paradicsom vodka',
                    'Mai Tai': 'koktel|#f0902f|tumb|tiki rum zombie hurricane singapore sling planters punch',
                    'Sex on the Beach': 'koktel|#ff7f3f|high|barack vodka swimming',
                    'Tequila Sunrise': 'koktel|#ff8a3a|high|narancs grenadine',
                    'Long Island': 'koktel|#b8692a|high|iced tea',
                    'Gin Fizz': 'koktel|#eef0c8|high|tom collins citrom',
                    'Pisco Sour': 'koktel|#f0e3a8|tumb|perui pisco',
                    Bramble: 'koktel|#a23a78|tumb|szeder gin clover club',
                    'Kék lagúna': 'koktel|#3fa9e0|high|blue lagoon hawaii curacao vodka',
                    Sidecar: 'koktel|#f0b24a||konyak kamikaze',
                    'Mint Julep': 'koktel|#c98a3c|tumb|menta bourbon',
                    Aviation: 'koktel|#c5b5ea||last word gin ibolya',
                    Bólé: 'koktel|#e8506a|tumb|puncs gyümölcs sangria sangría bowle'
                }
            ],
            [
                'Erős és krémes koktél',
                'Koktél',
                {
                    Negroni: 'eroskoktel|#d13a1e|tumb|campari gin boulevardier sbagliato americano',
                    'Old Fashioned': 'eroskoktel|#c06a22|tumb|whisky bourbon sazerac',
                    Martini: 'eroskoktel|#e6ecd0|mart/-|dry gin vodka olívabogyó vesper gibson',
                    Manhattan: 'eroskoktel|#a83a1c|mart/-|rye vermut rob roy',
                    'Piña Colada': 'kremes|#fbeec2|high|pina kókusz ananász',
                    'Espresso Martini': 'kremes|#4a2415|mart/-|kávé vodka',
                    'White Russian': 'kremes|#e8d2b4|tumb|tejszín kahlua fehér orosz tejszínes grasshopper alexander',
                    'Black Russian': 'eroskoktel|#3d1c10|tumb|kávélikőr vodka fekete orosz',
                    Godfather: 'eroskoktel|#b5641f|tumb|amaretto whisky',
                    'Brandy Alexander': 'kremes|#dcbb92||konyak kakaó',
                    'Rövid koktél': 'eroskoktel|#ff6a8a|shot|shot feles b52 kamikaze feles shooter',
                    'Ír kávé': 'tejeskave|#54281a|cup|irish coffee',
                    Grog: 'forralt|#b5642a|cup|forró rum toddy'
                }
            ],
            [
                'Longdrink és spritz',
                'Koktél',
                {
                    'Gin tonik': 'long|#d3ecd9|high/tonic|gin tonic gt gin-tonik tonikos',
                    Spritz: 'long|#ff7a2e|wine|aperol campari veneziano',
                    Hugo: 'long|#e0ecb0|wine|bodza prosecco',
                    Mimosa: 'long|#ffb63a|flute|narancs pezsgő buck fizz',
                    Bellini: 'long|#ffb491|flute|barack prosecco rossini',
                    'Kir Royal': 'long|#c23a62|flute|cassis pezsgő',
                    'French 75': 'long|#f3e29a|flute|gin pezsgő',
                    'Cuba Libre':
                        'long|#7a3418|high/tonic|rum kóla whisky vodka whisky-kóla whiskey bourbon rum-kóla vodka-kóla kólás',
                    'Moscow Mule': 'long|#ecd59a|high/tonic|gyömbér vodka',
                    'Dark and Stormy': 'long|#9a5524|high/tonic|rum gyömbér',
                    'Vodka-energiaital': 'long|#d8e24a|high/tonic|vodka red bull jägerbomb jagerbomb',
                    'Vörösboros kóla': 'long|#5a1426|high/tonic|vbk kalimotxo vadász bor kóla',
                    'Vodka-narancs': 'long|#ffae33|high/tonic|screwdriver vodka szóda vodka-szóda garibaldi',
                    Longdrink: 'long|#f7c25c|high/tonic|highball kevert tonik szóda collins'
                }
            ],
            [
                'Alkoholmentes koktél',
                '0 Koktél',
                {
                    'Alkoholmentes koktél': 'mocktail|#ff8f6b||mocktail virgin mentes',
                    'Virgin mojito': 'mocktail|#cdeaa6|high|menta lime mentes',
                    'Alkoholmentes spritz': 'mocktail|#ff9350|wine|crodino mentes'
                }
            ],
            [
                'Bor',
                'Bor',
                {
                    Bor: 'vorosbor|#8a1236',
                    Vörösbor:
                        'vorosbor|#7a0f2e||kékfrankos cabernet merlot egri bikavér pinot noir villányi szekszárdi kadarka portugieser zweigelt syrah shiraz malbec blaufränkisch tempranillo chianti primitivo bikaver vörös franc cuvée cuvee száraz félédes',
                    Fehérbor:
                        'feherbor|#efdc8a||furmint olaszrizling chardonnay sauvignon irsai cserszegi fűszeres hárslevelű badacsonyi riesling rajnai rizling pinot grigio szürkebarát cserszegi egri csillag olivér tramini királyleányka juhfark kéknyelű blanc zöldveltelini fehér cuvée száraz félédes',
                    Rozé: 'feherbor|#f7a3a0||rose rozébor rosé',
                    Siller: 'vorosbor|#c43352||',
                    Narancsbor: 'feherbor|#ee9a3c||orange héjon erjesztett',
                    'Tokaji aszú': 'edesbor|#e7a12c||puttonyos szamorodni eszencia tokaj',
                    'Édes bor':
                        'edesbor|#edb84c||késői szüret jégbor desszertbor muskotály ottonel lambrusco félédes ice wine',
                    Portói: 'edesbor|#6f1424||port sherry madeira marsala likőrbor porto',
                    Gyümölcsbor: 'edesbor|#a81f4c||meggybor ribizlibor',
                    Fröccs: 'froccs|#f0dd96|high/-|nagyfröccs hosszúlépés szóda rozéfröccs kisfröccs házmester viceházmester krúdy sportfröccs bor',
                    'Forralt bor': 'forralt|#8d1a34|cup|glühwein fűszeres forraltbor',
                    'Alkoholmentes bor': 'feherbor|#f0d98c||mentes 0,0'
                }
            ],
            [
                'Pezsgő',
                'Pezsgő',
                {
                    Pezsgő: 'pezsgo|#f3cf6b||törley hungaria brut száraz félszáraz bb sauska kreinbacher garamvári',
                    Champagne: 'pezsgo|#f0c65c||sampányi moet veuve clicquot francia dom perignon',
                    Prosecco: 'pezsgo|#f6dc8c||olasz',
                    Cava: 'pezsgo|#f1cd68||spanyol',
                    'Rozé pezsgő': 'pezsgo|#f8a8a0||rose',
                    'Édes pezsgő': 'pezsgo|#f4c04e||asti doux félédes martini',
                    Gyöngyözőbor: 'pezsgo|#f3e0a0||frizzante',
                    'Alkoholmentes pezsgő': 'pezsgo|#f7e3a4||mentes kölyökpezsgő'
                }
            ],
            [
                'Pálinka és párlat',
                'Pálinka',
                {
                    Pálinka:
                        'palinka|#e9cf8f||házi kerítésszaggató fütyülős futyulos zwack vilmos rézangyal árpád agárdi panyolai bolyhos kisüsti törköly',
                    Szilvapálinka: 'palinka|#d9c2e0||szilva szatmári szilvórium slivovitz',
                    Barackpálinka: 'palinka|#f5bd72||sárgabarack kecskeméti barack',
                    Körtepálinka: 'palinka|#e3e09a||vilmoskörte körte',
                    Almapálinka: 'palinka|#e0e6a4||alma',
                    Meggypálinka: 'palinka|#eaa6a8||meggy cseresznye cseresznyepálinka',
                    Szőlőpálinka: 'palinka|#dfe0b8||törköly szőlő irsai muskotály',
                    Birspálinka: 'palinka|#efd569||birs',
                    'Bogyós pálinka': 'palinka|#d9a4c4||málna ribizli szeder bodza',
                    'Ágyas pálinka': 'palinka|#c9873e||gyümölcságyas érlelt',
                    'Mézes pálinka': 'likor|#e5a93a||méz',
                    Grappa: 'palinka|#f0ead0||olasz törköly',
                    Rakija: 'palinka|#ecdca6||rakia szerb balkán slivovica',
                    Pisco: 'palinka|#f1ecd0||perui chilei szőlő',
                    Gyümölcspárlat: 'palinka|#ece2c4||obstler gyümölcspárlat szeszesital',
                    Schnapps: 'palinka|#eee6c8||snapsz német'
                }
            ],
            [
                'Whisky',
                'Whisky',
                {
                    Whisky: 'whisky|#b8621a||whiskey skót scotch',
                    'Single malt': 'whisky|#c06c1f||skót glenfiddich glenlivet macallan balvenie dalmore aberlour',
                    'Blended whisky':
                        'whisky|#bd6a22||kevert johnnie walker ballantines chivas regal skót grants famous grouse teachers',
                    'Tőzeges whisky': 'tozeges|#c9862f||islay laphroaig ardbeg lagavulin talisker füstös',
                    'Ír whiskey': 'whisky|#d08a34||jameson tullamore bushmills irish',
                    Bourbon:
                        'whisky|#a9501a||jim beam makers mark amerikai four roses bulleit woodford wild turkey maker',
                    'Tennessee whiskey': 'whisky|#a14b19||jack daniels daniel',
                    Rozswhisky: 'whisky|#a85520||rye rozs',
                    'Japán whisky': 'whisky|#cc8130||nikka hibiki yamazaki suntory',
                    'Ízesített whisky': 'likor|#cf7a26||fireball honey mézes almás tennessee honey apple'
                }
            ],
            [
                'Gin',
                'Gin',
                {
                    Gin: 'gin|#bfe6cf||hendricks kalumba opera roku malfy',
                    'London dry gin': 'gin|#d2ecda||bombay beefeater tanqueray gordons',
                    'Ízesített gin': 'gin|#f5b3c6||pink eper',
                    'Érlelt gin': 'gin|#e2c281||hordós',
                    Kökénygin: 'likor|#8c2348||sloe'
                }
            ],
            [
                'Vodka',
                'Vodka',
                {
                    Vodka: 'vodka|#bfe3f2|shot|absolut finlandia royal smirnoff grey goose kalinka russian standard stolichnaya belvedere beluga skyy',
                    'Ízesített vodka': 'vodka|#f7c3b4|shot|citromos vaníliás'
                }
            ],
            [
                'Tequila és mezcal',
                'Tequila',
                {
                    Tequila: 'tequila|#ecd98c|shot|jose cuervo sierra olmeca patron',
                    'Tequila blanco': 'tequila|#e9eed2|shot|silver ezüst',
                    'Tequila reposado': 'tequila|#e6bd58|shot|pihentetett arany gold anejo érlelt',
                    Mezcal: 'tequila|#dcc98f|shot|füstös agávé'
                }
            ],
            [
                'Brandy és konyak',
                'Brandy',
                {
                    Brandy: 'brandy|#a8501d|snif|metaxa borpárlat lánchíd lanchid',
                    Konyak: 'brandy|#98421a|snif|cognac hennessy remy martin martell',
                    Armagnac: 'brandy|#8e3e1a|snif|',
                    Calvados: 'brandy|#c27a2c|snif|almapárlat'
                }
            ],
            [
                'Rum',
                'Rum',
                {
                    Rum: 'rum|#8f4a1c||stroh',
                    'Fehér rum': 'rum|#eee3b8||bacardi havana club',
                    'Érlelt rum': 'rum|#7c3a14||barna zacapa diplomatico havana don papa bumbu plantation appleton',
                    'Fűszeres rum': 'rum|#a65a20||captain morgan spiced kraken',
                    Cachaça: 'rum|#e6d99a||cachaca brazil cukornád'
                }
            ],
            [
                'Likőr és keserű',
                'Likőr',
                {
                    Likőr: 'likor|#8b2f6b',
                    Gyomorkeserű:
                        'keseru|#4a1d12||unicum jägermeister jager zwack fernet becherovka hubertus st ramazzotti averna montenegro amaro rigai balzsam aperitivo',
                    Gyógynövénylikőr: 'keseru|#6f7d2a||chartreuse',
                    Krémlikőr: 'kremes|#d9b48c||baileys tejszín sheridans',
                    Kávélikőr: 'likor|#4b2414||kahlua tia maria',
                    Narancslikőr: 'likor|#f29a2e||cointreau grand marnier triple sec curacao blue',
                    Citromlikőr: 'likor|#f7df58||limoncello',
                    Gyümölcslikőr:
                        'likor|#c0284c||meggylikőr málna barack szeder cassis xuxu passoa midori chambord vilmos maracuja dinnye',
                    Kókuszlikőr: 'likor|#f3ecdc||malibu',
                    Mandulalikőr: 'likor|#b5601f||amaretto disaronno',
                    Csokilikőr: 'likor|#5f2d18||csoki mozart',
                    Tojáslikőr: 'kremes|#f6d469||advocaat',
                    Mentalikőr: 'likor|#4cb58c||menta',
                    Ánizsos: 'anizs|#eef0dc|high/-|ouzo pastis sambuca raki arak ricard',
                    Abszint: 'anizs|#a9cf6a||absinthe üröm'
                }
            ],
            [
                'Aperitif',
                'Vermut',
                {
                    Vermut: 'vermut|#c4412b||cinzano martini rosso bianco vermouth lillet',
                    'Száraz vermut': 'vermut|#eee2a6||dry',
                    'Keserű aperitif': 'keseru|#e2411f||campari aperol cynar'
                }
            ],
            [
                'Szaké és távol-keleti',
                'Szaké',
                {
                    Szaké: 'rizs|#f0eedd||sake rizsbor japán szake',
                    Szodzsu: 'rizs|#d9efe0||soju koreai jinro',
                    Umeshu: 'edesbor|#e6bf52|tumb|szilvabor japán',
                    Makgeolli: 'rizs|#f5f0e2||koreai rizs',
                    Baijiu: 'vodka|#eef2ee||kínai maotai'
                }
            ],
            [
                'Cider és könnyű alkoholos',
                'Cider',
                {
                    Cider: 'cider|#f2c04a|high|somersby almabor strongbow kingswood',
                    Körtecider: 'cider|#e6e28c|high|perry körte',
                    'Gyümölcsös cider': 'cider|#ee6d7e|high|kopparberg bogyós eper',
                    Mézbor: 'mez|#ecab34|wine|mead méz mézsör braggot',
                    'Hard seltzer': 'seltzer|#dff0ec|high|szénsavas white claw',
                    'Alkoholos üdítő':
                        'seltzer|#ffc04d|high|breezer smirnoff ice rtd dobozos bacardi vodka kóla jack dobozos'
                }
            ],
            [
                'Kávé',
                '0 Kávé',
                {
                    Kávé: 'kave|#4c2413|cup|fekete hosszú coffee kapszulás nespresso',
                    Eszpresszó: 'kave|#3c1a0d|cup|espresso ristretto dupla presszó presszókávé lungo rövid',
                    Americano: 'kave|#5a2a15|cup|hosszú kávé',
                    Mokka: 'tejeskave|#7a4527|cup|mocha moccha csokis kávé',
                    'Instant kávé': 'kave|#6b3a20|cup|nescafe 3in1 neszkávé oldódó',
                    'Koffeinmentes kávé': 'kave|#5e3019|cup|decaf',
                    'Filteres kávé': 'kave|#5d2c17|cup|v60 aeropress french press specialty kotyogós',
                    Cappuccino: 'tejeskave|#c9996a|cup|kapucsínó',
                    Latte: 'tejeskave|#d9b088|cup|macchiato tejeskávé machiato',
                    'Flat white': 'tejeskave|#c08f62|cup|cortado',
                    Jegeskávé: 'tejeskave|#b98a5f|high|frappé frappe frappuccino dalgona affogato',
                    'Cold brew': 'kave|#532818|high|hideg nitro'
                }
            ],
            [
                'Tea',
                '0 Tea',
                {
                    Tea: 'tea|#c9702a|cup|rooibos',
                    'Fekete tea': 'tea|#a24a1c|cup|earl grey angol',
                    'Zöld tea': 'tea|#cdd676|cup|sencha jázmin',
                    'Fehér tea': 'tea|#ead9a0|cup|white',
                    'Oolong tea': 'tea|#c98f3a|cup|ulong puerh',
                    Gyümölcstea: 'tea|#d13a4c|cup|bogyós',
                    Gyógytea: 'tea|#e3b64e|cup|kamilla menta rooibos hársfa csipkebogyó csalán',
                    Matcha: 'tejeskave|#94b84a|cup|latte',
                    Chai: 'forralt|#c68a50|cup|fűszeres masala',
                    Maté: 'tea|#a9b552|cup|yerba',
                    'Bubble tea': 'tejes|#d9a77c|high/-|boba bubi tapióka',
                    'Jeges tea': 'udito|#d9822f|high|ice tea xixo fuze nestea lipton fuzetea arizona jegestea'
                }
            ],
            [
                'Üdítő, lé, víz',
                '0 Üdítő',
                {
                    Must: 'le|#dcc268|wine|murci szőlőlé szőlőmust gyerekpezsgő',
                    'Forró alma': 'forralt|#d98a34|cup|almapuncs puncs',
                    Üdítő: 'udito|#ff93ad||márka traubi szénsavas szénsavas dr pepper mountain dew topjoy jaffa',
                    Kóla: 'udito|#4a1f12||coca cola pepsi cola coke zero cherry light',
                    Narancsüdítő: 'udito|#ff9f2a||fanta mirinda',
                    'Citromos üdítő': 'udito|#eaf0b0||sprite 7up',
                    Limonádé: 'udito|#f7ec9a||házi citrom lemonade bodzás levendulás uborkás',
                    Szörp: 'udito|#e05a7a||bodza málna szóda bodzaszörp málnaszörp',
                    Tonik: 'udito|#e8f2ee||tonic schweppes kinley bitter lemon canada dry',
                    Gyömbérsör: 'fermentalt|#ecd9a0||ginger beer ale gyömbér gyömbérital',
                    Gyümölcslé: 'le|#ffae3a|high/-|rostos narancslé almalé cappy juice pago rauch sió hohes',
                    'Frissen facsart lé': 'le|#ff9a1f|high/-|narancs préselt',
                    Smoothie: 'le|#e25b86|high/-|gyümölcs turmix',
                    Zöldséglé: 'le|#d8482c|high/-|paradicsomlé répalé zöldség',
                    Kombucha: 'fermentalt|#dda04a||erjesztett tea',
                    Kvasz: 'fermentalt|#99551f|high/-|kenyér kvass',
                    Sportital: 'udito|#6fc7ee||izotóniás powerade gatorade izo elektrolit',
                    'Ízesített víz': 'viz|#d6f0ee||vitamin citromos',
                    Ásványvíz: 'viz|#d4ecf5|high/-|víz szóda szénsavas mentes szentkirályi theodora szódavíz csapvíz',
                    Kókuszvíz: 'le|#eef2e6|high/-|coconut water kókusz',
                    'Aloe vera ital': 'le|#d8efc0|high/-|aloe',
                    Jégkása: 'udito|#5cc3f0|high/-|slush slushy granita'
                }
            ],
            [
                'Energia ital',
                '0 Energia ital',
                { 'Energia ital': 'energia|#c3e02e||red bull hell monster burn energy energiaital bomba' }
            ],
            [
                'Forró csoki és tejes ital',
                '0 Tejes ital',
                {
                    'Forró csoki': 'csoki|#5b2a17|cup|hot chocolate forrócsoki',
                    Kakaó: 'csoki|#94603c|cup|',
                    Turmix: 'tejes|#f5b9c6|high/-|milkshake shake banán eper gyümölcsturmix',
                    Fehérjeturmix: 'tejes|#e5cba6|high/-|protein shake whey',
                    Tej: 'tejes|#fbf8f0|high/-|milk laktózmentes',
                    'Golden latte': 'tejeskave|#edb53c|cup|kurkuma arany tej',
                    Ivójoghurt: 'tejes|#f8efe6|high/-|ayran kefir lassi',
                    'Növényi ital': 'tejes|#eee2cc|high/-|zabital mandulatej szója'
                }
            ],
            ['Egyéb', 'Egyéb', { Egyéb: 'egyeb|#5ec2b0||más ismeretlen' }]
        ]
    };

    // ============================================================
    // KERESÉS A TÍPUSOK KÖZÖTT
    // ============================================================

    const plain = SorUi.plainText;
    // { name, kind, group, category, isAlcoholFree, family, like, own, words } – like csak a saját típusnál van
    const types = [];
    const byName = { beer: new Map(), drink: new Map() };

    function addType(type, keywords = '') {
        const own = plain(`${type.name} ${keywords}`);
        const record = { ...type, own: ` ${own} `, words: type.like ? own : `${own} ${plain(type.group)}` };
        types.push(record);
        byName[type.kind].set(plain(type.name), record);
        return record;
    }

    for (const [kind, groups] of Object.entries(GROUPS)) {
        for (const [group, main, entries] of groups) {
            const isFreeGroup = main.startsWith('0 ');
            const category = main.replace('0 ', '');
            for (const [name, line] of Object.entries(entries)) {
                const [familyId, color, shape = '', keywords] = line.split('|');
                const [form, extra] = shape.split('/');
                const look = { base: category, color };
                if (form) {
                    look.form = form;
                    // A saját pohárformához csak jég illik magától, a többi díszítést ki kell írni
                    if (form !== SorUi.LOOKS[category].form) look.extra = ['tumb', 'high'].includes(form) ? 'ice' : '';
                    if (extra) look.extra = extra;
                }
                // A főkategória saját kinézete már kész a ui.js-ben
                if (!Object.hasOwn(SorUi.LOOKS, name)) SorUi.addLook(name, look);
                const isAlcoholFree = isFreeGroup || /^(alkoholmentes|malátaital)/i.test(name);
                addType({ name, kind, group, category, isAlcoholFree, family: FAMILIES[familyId] }, keywords);
            }
        }
    }

    // A saját típus mindent attól kap, amelyikhez hasonlít, a poharát is
    function addOwnType(kind, name, like) {
        const existing = byName[kind].get(plain(name));
        if (existing) return existing;
        const model = byName[kind].get(plain(like)) || guess(kind, like || name);
        return addType({ ...model, name, like: model.like || model.name });
    }

    // Hány betűt kell átírni, hogy az egyik szóból a másik legyen
    function distance(a, b) {
        let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
        for (let i = 1; i <= a.length; i++) {
            const row = [i];
            for (let j = 1; j <= b.length; j++) {
                row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] !== b[j - 1]));
            }
            previous = row;
        }
        return previous[b.length];
    }

    /* Névre, márkára és csoportra keres. Ha nincs pontos találat (isGuess), a legtöbb szóban egyező,
       akár elgépelt neveket adja vissza. */
    function search(query, kind) {
        const text = plain(query);
        const words = text.split(/\s+/).filter(Boolean);
        const candidates = types.filter((type) => type.kind === kind);
        const rank = ({ name, own }) => {
            const plainName = plain(name);
            if (plainName === text) return 0;
            if (plainName.startsWith(text)) return 1;
            if (own.includes(` ${text} `)) return 2;
            return plainName.includes(text) ? 3 : 4;
        };
        const hits = candidates
            .filter((type) => words.every((word) => type.words.includes(word)))
            .sort((a, b) => rank(a) - rank(b));
        if (hits.length) return { hits, isGuess: false };

        const allowedTypos = (word) => (word.length > 6 ? 2 : word.length > 3 ? 1 : 0);
        const typosIn = (type, word) =>
            Math.min(
                ...type.words.split(' ').map((other) => {
                    if (other === word || (word.length > 3 && other.startsWith(word))) return 0;
                    return Math.abs(other.length - word.length) > 2 ? Infinity : distance(word, other);
                })
            );
        const near = candidates
            .map((type) => {
                const typos = words
                    .map((word) => [typosIn(type, word), allowedTypos(word)])
                    .filter(([count, allowed]) => count <= allowed)
                    .map(([count]) => count);
                return { type, matches: typos.length, typos: typos.reduce((a, b) => a + b, 0) };
            })
            .filter(({ matches }) => matches > 0)
            .sort((a, b) => b.matches - a.matches || a.typos - b.typos || a.type.name.length - b.type.name.length);
        const best = near.filter(({ matches }) => matches === near[0].matches).slice(0, 5);
        return { hits: best.map(({ type }) => type), isGuess: true };
    }

    // A névhez legközelebb álló ismert típus, akkor is, ha semmi nem egyezik
    function guess(kind, name) {
        const [hit] = plain(name) ? search(name, kind).hits : [];
        if (hit) return hit;
        // Sörnél a régi, szabadon beírt nevekből kulcsszavak döntik el a fajtát
        return byName[kind].get(plain(kind === 'beer' ? SorUi.beerLook(name) : 'Egyéb'));
    }

    // Az értékelt ital fajtájának neve: a listákban és a keresésben ez jelenik meg
    const nameOf = (kind, { type, category, details }) => (kind === 'beer' ? type : details?.style || category) || '';

    // Az értékelt ital típusa. A régi, szabadon beírt nevek is kapnak szempontokat, de a listába nem kerülnek be
    function typeOf(kind, item) {
        const name = nameOf(kind, item) || 'Egyéb';
        const { like } = item.details || {};
        const known = byName[kind].get(plain(name));
        if (known || like) return known || addOwnType(kind, name, like);
        const model = guess(kind, name);
        return { ...model, name, like: model.like || model.name };
    }

    // Régi, szabadon beírt névnél a kulcsszavak döntenek (pl. APA → IPA és pale ale), ha egyértelműek
    const keywordGroups = new Map();
    function keywordGroup(kind, name) {
        const key = `${kind}:${plain(name)}`;
        if (!keywordGroups.has(key)) {
            const matches = types.filter(
                (type) => type.kind === kind && !type.like && type.own.includes(` ${plain(name)} `)
            );
            const groups = new Set(matches.map(({ group }) => group));
            keywordGroups.set(key, groups.size === 1 ? matches[0].group : '');
        }
        return keywordGroups.get(key);
    }

    // A statisztika csoportja; az ismeretlen név önmaga marad
    function groupOf(kind, item) {
        const name = nameOf(kind, item);
        const known = byName[kind].get(plain(name)) || byName[kind].get(plain(item.details?.like));
        return known?.group || keywordGroup(kind, name) || name || 'Egyéb';
    }

    return {
        BASE,
        get: (kind, name) => byName[kind].get(plain(name)),
        groups: (kind) =>
            GROUPS[kind].map(([group]) => [group, types.filter((type) => type.kind === kind && type.group === group)]),
        count: (kind) => types.filter((type) => type.kind === kind && !type.like).length,
        categories: () => [...new Set(GROUPS.drink.map(([, main]) => main.replace('0 ', '')))],
        search,
        guess,
        addOwnType,
        nameOf,
        typeOf,
        groupOf
    };
})();
