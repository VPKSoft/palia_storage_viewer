# Palia Storage Viewer

Palia Storage Viewer näyttää Palian varastoarkkujesi ja lukkolaatikkosi tavarat haettavina kortteina, joten voit tarkistaa tavarasi kävelemättä pelissä varastolle.

![Pääikkuna ja varaston tavarat](main-view.png)

## Varaston lukeminen

1. Käynnistä Palia ja siirry hahmollasi pelimaailmaan.
2. Paina työkalurivin **Virkistä**-painiketta, valitse **Tiedosto → Lue varasto** tai paina **F5**.

Varasto luetaan vain pyydettäessä. Lue se uudelleen aina, kun haluat nähdä pelissä tehdyt muutokset.

Jos peli päivittää varastoa lukemisen aikana, sovellus yrittää hetken uudelleen. Jos osa tavaroista ei silloinkaan lataudu, vain latautuneet tavarat päivitetään, muut säilyttävät aiemmat määränsä ja varoitus pyytää lukemaan varaston uudelleen.

### Kun peli on suljettu

Jokaisen onnistuneen lukemisen jälkeen sovellus tallentaa varaston tietokoneellesi. Kun käynnistät sovelluksen tai peli on suljettu, näytetään viimeksi tallennettu varasto ja sen lukemisaika. Käynnistä Palia ja lue varasto uudelleen nähdäksesi nykyisen varaston.

## Tavaroiden etsiminen

![Hakukenttä ja suodattimet tavaroiden yläpuolella](filters.png)

- **Haku** etsii tavaroita nimen, kategorian tai kuvauksen perusteella. Pienet kirjoitusvirheet sallitaan.
- **Kategoria** rajaa tavarat yhteen kategoriaan, kuten *Fish* tai *Furniture*. Kategorian valinta näyttää myös sen alakategorioiden tavarat. Omat kategoriasi näkyvät ensimmäisinä merkki-ikonilla; pelin kategorioilla on peliohjainikoni.
- **Varasto / Lukkolaatikko** näyttää vain toisen paikan tavarat tai molempien.
- **Laatu** näyttää vain tähdelliset tai vain tavalliset tavarat. Saman tavaran tähdelliset ja tavalliset pinot näytetään erikseen.
- **Tilaa viemättömät** näyttää tai piilottaa tavarat, jotka eivät vie tilaa varastosta, kuten sisustus, sävyt, tapetit, lattiat ja eläinten herkut. Painike on korostettu, kun ne näytetään.
- **Järjestys** lajittelee tavarat osuvuuden, määrän, nimen tai kategorian mukaan.

Suodattimien alla oleva rivi kertoo, kuinka täynnä varasto ja lukkolaatikko ovat (tilaa viemättömien tavaroiden määrä suluissa), montako tavaraa näytetään ja niiden yhteismäärän.

## Omat kategoriat

Kokoa tavaroita omiin kategorioihin, kuten *Lahjat Hassianille* tai *Myytävät*. Tavarat pysyvät myös pelin kategorioissaan, ja tavara voi kuulua moneen omaan kategoriaan.

![Valitut tavarat omien kategorioidensa tunnisteineen ja kategoriasuodatin, jossa on oma kategoria](custom-categories.png)

1. Paina suodattimien vieressä **Valitse**. Tavaran napsautus valitsee sen nyt wikin avaamisen sijaan; lopeta painamalla uudelleen **Valitse**, **Valmis** tai **Esc**.
2. Napsauta haluamiasi tavaroita tai paina **Valitse kaikki näytetyt**, jolloin valitaan kaikki haun ja suodattimien näyttämät tavarat.
3. Paina **Lisää kategoriaan** ja valitse kategoria, tai **Uusi kategoria...** luodaksesi nimetyn kategorian.

**Poista kategoriasta** poistaa valitut tavarat omasta kategoriasta. Oma kategoria sisältää itse tavaran, joten sen varaston ja lukkolaatikon pinot sekä tähdelliset ja tavalliset pinot kuuluvat kaikki siihen.

Kortit näyttävät tavaran omat kategoriat violetteina tunnisteina. Kategorian voi nimetä uudelleen tai poistaa painamalla **Hallitse kategorioita** valintapalkissa tai kategoriasuodattimen alaosassa. Kategorian poisto ei poista tavaroita. Kategoriat tallennetaan asetusten mukana.

## Näkymät

Vaihda näkymää suodattimien vieressä olevilla painikkeilla:

- **Korttinäkymä** näyttää jokaisen tavaran kuvan, nimen, kategorian, kuvauksen ja määrän.
- **Kuvakenäkymä** näyttää vain kuvat ja määrät, joten ruudulle mahtuu paljon enemmän tavaroita.

Napsauta tavaraa avataksesi sen sivun [paliawiki.org](https://paliawiki.org)-sivustolla.

### Ryhmittely hinnan mukaan

Peli pitää valmistetut tavarat, kuten ruoat, eri pinoissa, jos niiden ainesten myyntiarvo on ollut erilainen. Työkalurivin **kolikkopainike** valitsee, miten nämä pinot näytetään:

- **Pois** (oletus): pinot yhdistetään yhdeksi tavaraksi.
- **Päällä**: jokainen ainesten arvo näytetään omana tavaranaan, ja arvo näkyy kortissa. Kuvakenäkymässä arvon näkee viemällä osoittimen tavaran päälle.

Arvo on ainesten arvo; tavarasta saatava hinta voi poiketa siitä. Valinta muistetaan, eikä se vaikuta vientiin.

## Vienti

Valitse **Tiedosto → Vie JSON-tiedostoon...** tai paina työkalurivin vientipainiketta ja valitse tiedosto. Tiedostossa on jokainen tavara kerran nimineen, tavallisine määrineen (`inventory`) ja tähdellisine määrineen (`starred_inventory`). Varaston ja lukkolaatikon tavarat yhdistetään. Tiedoston voi tuoda [Game Item Trackeriin](https://github.com/VPKSoft/game-item-tracker) toiminnolla **Import amounts**; määrät kohdistuvat tavallisen ja tähdellisen version *Inventory*-laskuriin.

![Tavaroiden vienti JSON-tiedostoon](export.png)

## Asetukset

**Tiedosto → Asetukset** -kohdassa voit vaihtaa kielen, kytkeä tumman tilan päälle tai pois ja valita, muistetaanko ikkunan sijainti ja koko (oletuksena päällä).

## Ongelmatilanteet

| Ongelma | Mitä tehdä |
| --- | --- |
| *Palia ei ole käynnissä* | Käynnistä peli ja siirry pelimaailmaan ennen varaston lukemista. |
| Määrät näyttävät vääriltä | Lue varasto uudelleen; peli on voinut päivittää varastoa lukemisen aikana. |
| Tavaralla ei ole kuvaa tai kategoriaa | Tavara puuttuu sovelluksen mukana tulevista wikitiedoista. Sen nimi muodostetaan pelin tiedoista. |
| Mitään ei näy pelin päivityksen jälkeen | Pelin muistirakenne on voinut muuttua. Tarkista uusi versio kohdasta **Apu → Tietoja**. |

## Turvallisuus

Sovellus vain **lukee** pelin muistia. Se ei koskaan muuta mitään pelissä, ja se lukee vain oman varastosi. Tämä on epävirallinen fanisovellus, eikä se ole Palian tekijöiden tekemä; käyttö omalla vastuulla.

Tavaroiden kuvat ja kategoriat ovat Palia Wikin kirjoittajien tekemiä, ja ne on lisensoitu CC BY-SA 4.0 -lisenssillä.
