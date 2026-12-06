# Koma

Velg de beste bildene fra en filmet fotoseanse (og fra HEIC-foto), raskt, mobil først og desktop deretter. Alt skjer i nettleseren.

## Flyt

1. **Legg til** – én knapp, flere filer samtidig: video (mp4/mov/webm …) og foto (HEIC/HEIF/JPEG/PNG). Flere filer kan legges til senere.
2. **Kontaktark** – rutenett over alle kilder. Video samples hvert N. sekund (0,5 / 1 / 2 / 5, standard 1 s), foto er én rute hver. Rutene lastes inn etter hvert, de synlige først. Klyp (touch) eller +/- endrer antall kolonner, en segmentert kontroll endrer intervallet. «Foreslåtte» viser bare bildene skåringen anbefaler.
3. **Visning** – trykk på en rute for fullskjerm. Sveip går til forrige/neste rute. Stripen nederst og ‹ › flytter ett bilde om gangen. Dobbelttrykk eller klyp for å zoome og panorere når skarpheten skal sjekkes. «Skarpest» hopper til det skarpeste bildet innenfor ±0,5 s. Stor stjerneknapp innen tommelens rekkevidde. Tastatur på desktop.
4. **Valgte** – fast felt nederst: «12 valgt · Lagre». Trykk på antallet for å åpne en skuff med miniatyrer (trykk for å åpne, × for å fjerne). Valgene lagres i IndexedDB per fil og overlever omlasting og at iOS lukker fanen.
5. **Lagre** – to steg, fordi `navigator.share` trenger et nytt trykk: (a) koding med fremdrift, (b) «Del 12 bilder» åpner delingsarket på iOS/Android. På desktop eller uten fildeling lastes en ZIP ned. Videobilder lagres som JPEG 92 % som standard, foto som originalfilen.

## Forslag (skåring)

Beregnes på hver miniatyr mens den lages:

- skarphet = varians av Laplace på en nedskalert gråtoneversjon
- bevegelse = gjennomsnittlig absolutt forskjell mot forrige rute i samme video

En rute foreslås når den er den skarpeste i en rolig serie (lite bevegelse) og ligger over kildens median. For foto brukes bare skarphet, og den øverste tredjedelen foreslås.

## Tekster

Norsk og kort. Bare tekst som navngir en handling eller en tilstand. Feilmeldinger sier hva man kan gjøre.
