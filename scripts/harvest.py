#!/usr/bin/env python3
"""Writes content/data/{wikidata,wordnet}.txt: accepted answers taken from open data, tiered by how well known they are.

Run by hand when the prompt list grows; the output is committed, so builds need neither the network nor this script.
  npm pack wordnet-db   and unpack it         (WordNet 3.1, Princeton licence)
  pip install wordfreq                        (used only to rank words)
  python3 scripts/harvest.py <path to wordnet-db/dict> [wordnet|wikidata]
Wikidata is CC0. Its tiers come from how many Wikipedias have an article; WordNet's from how common the word is.
"""
import json, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'content/data'
PLAIN = re.compile(r"^[A-Za-z\u00c0-\u00d6\u00d8-\u00f6\u00f8-\u024f0-9 '\-.,&!?+#/():\"%°]+$")
TIERS = ['likely', 'uncommon', 'rare', 'strange']
BLOCKED = re.compile(r'\b(nigg\w*|negro\w*|fag\w*|dyke|tranny|spic|kike|chink|gook|wog|coon|darky|darkie|paki|retard\w*|whore|slut|hooker|rap(e|ist)|incest|paedophil\w*|pedophil\w*|genocide|holocaust|cunt|fuck\w*|shit\w*|porn\w*|dildo|penis|vagina|clitoris|orgasm|hitler|suicide)\b', re.I)


def usable(name: str) -> bool:
    return 1 < len(name) <= 44 and bool(PLAIN.match(name)) and not BLOCKED.search(name) and not re.match(r'^(Q\d+|[\d\W]+)$|.* at the \d{4}', name)


def write(path: Path, found: dict) -> None:
    with path.open('w') as f:
        for prompt, tiers in found.items():
            if not any(tiers.values()):
                continue
            f.write(f'# {prompt}\n')
            for tier in TIERS:
                if tiers.get(tier):
                    f.write(f"{tier}: {'; '.join('|'.join(filter(usable, names)) for names in tiers[tier] if usable(names[0]))}\n")
    print(path.name, sum(len(t) for p in found.values() for t in p.values()), 'answers,', path.stat().st_size // 1024, 'KB')


# ---- Wikidata ----------------------------------------------------------------------------------------------------

def kinds(name, *classes):
    """A named subquery with every kind of these classes. Found first, or the service tries every item there is."""
    return f"WITH {{ SELECT DISTINCT ?{name} WHERE {{ {' UNION '.join(f'{{ ?{name} wdt:P279* wd:{c} }}' for c in classes)} }} }} AS %{name}"

def of(*classes):
    """Instances or kinds of any of these classes."""
    return kinds('k', *classes), 'INCLUDE %k ?item wdt:P31|wdt:P279 ?k.'

def a(*classes):
    """Direct instances only: for classes too big to walk."""
    return '', ' UNION '.join(f'{{ ?item wdt:P31 wd:{c} }}' for c in classes)

def near(*classes):
    """Instances and direct kinds only: for classes whose tree runs away."""
    return '', ' UNION '.join(f'{{ ?item wdt:P31|wdt:P279 wd:{c} }}' for c in classes)

def who(*jobs):
    return '', ' UNION '.join(f'{{ ?item wdt:P106 wd:{c} }}' for c in jobs)

def role(*roles):
    return kinds('k', *roles), 'INCLUDE %k ?item wdt:P106|wdt:P31|wdt:P2868|wdt:P136 ?k.'

def genre(what, *genres):
    return kinds('g', *genres), f"INCLUDE %g ?item wdt:P136 ?g; wdt:P31 ?k. VALUES ?k {{ {' '.join('wd:' + c for c in what)} }}"

def taxon(root):
    return '', f"?item wdt:P171* wd:{root}."

BOOKS = ('Q7725634', 'Q8261', 'Q47461344', 'Q571', 'Q277759', 'Q1667921')
CREATURES = ('Q2239243', 'Q772636', 'Q50996514', 'Q107207945')
# prompt: ((named subquery, pattern), fewest Wikipedias, most answers)
WIKIDATA = {
    'cheese': (of('Q10943'), 2, 900), 'dessert': (of('Q182940'), 4, 900), 'ice-cream': (of('Q13233'), 2, 200),
    'soup': (of('Q41415', 'Q18533395'), 3, 700), 'sauce': (of('Q178359'), 3, 600), 'bread': (of('Q7802'), 3, 600), 'pasta': (of('Q178', 'Q192874'), 2, 500),
    'soft-drink': (of('Q147538', 'Q6097', 'Q8486', 'Q8492', 'Q3246609'), 4, 600), 'alcoholic-drink': (of('Q154', 'Q134768'), 4, 1000), 'sweet': (of('Q1194480', 'Q185217', 'Q134862'), 3, 500),
    'bird': (taxon('Q5113'), 45, 1800), 'fish': (taxon('Q127282'), 24, 900), 'reptile': (taxon('Q10811'), 28, 900),
    'mammal': (taxon('Q7377'), 38, 1300), 'dinosaur': (taxon('Q430'), 12, 1100),
    'extinct-animal': (('', '?item wdt:P141 wd:Q237350.'), 14, 500), 'australian-animal': (('', '?item wdt:P183 wd:Q408.'), 12, 500),
    'dog-breed': (of('Q39367'), 3, 900), 'cat-breed': (of('Q43577'), 3, 200), 'horse-breed': (of('Q1160573'), 3, 600), 'mushroom': (taxon('Q764'), 20, 500),
    'musical-instrument': (of('Q34379'), 5, 1100), 'job': (near('Q28640', 'Q12737077'), 8, 1500), 'sport': (of('Q31629', 'Q349'), 8, 700), 'table-game': (of('Q131436', 'Q142714', 'Q1191150'), 3, 1100),
    'dance': (of('Q107357104', 'Q11639'), 5, 700), 'music-genre': (of('Q188451'), 7, 1300), 'festival': (of('Q1445650', 'Q132241'), 8, 1300),
    'novel': (a('Q8261', 'Q7725634', 'Q47461344', 'Q1667921', 'Q277759'), 14, 2200), 'author': (who('Q36180', 'Q6625963', 'Q49757', 'Q214917'), 42, 2600),
    'band': (a('Q215380', 'Q5741069', 'Q216337', 'Q641066', 'Q9212979'), 18, 2400), 'singer': (who('Q177220', 'Q2252262', 'Q488205', 'Q2865819'), 38, 2600), 'video-game': (a('Q7889', 'Q7058673'), 12, 2600),
    'tv-show': (a('Q5398426', 'Q581714', 'Q117467246', 'Q1259759', 'Q63952888', 'Q15416'), 18, 2600), 'cartoon-character': (of('Q15711870', 'Q1114461', 'Q87576284', 'Q80447738'), 8, 1800),
    'artist': (who('Q1028181', 'Q1281618', 'Q483501', 'Q33231', 'Q644687'), 28, 2200), 'car-make': (of('Q786820', 'Q936518', 'Q1752459'), 5, 900), 'company': (a('Q4830453', 'Q6881511', 'Q891723', 'Q431289', 'Q783794', 'Q167270', 'Q46970', 'Q507619'), 24, 2400),
    'superhero': (role('Q188784', 'Q63998451'), 3, 1000),
    'school-subject': (near('Q11862829', 'Q336', 'Q2465832', 'Q4671286', 'Q1936384'), 22, 900), 'science-field': (near('Q11862829', 'Q336', 'Q2465832', 'Q4671286', 'Q1936384'), 12, 1400),
    'colour': (a('Q1075'), 1, 600), 'capital-city': (('', '?s wdt:P31 wd:Q3624078; wdt:P36 ?item.'), 5, 400), 'river': (a('Q4022'), 22, 2200), 'language': (of('Q34770', 'Q33742'), 16, 2200), 'currency': (of('Q8142'), 5, 700),
    'country': (a('Q6256', 'Q3624078', 'Q3024240', 'Q15634554', 'Q1763527', 'Q46395'), 14, 900), 'coastal-country': (('', '?item wdt:P31 wd:Q3624078. MINUS { ?item wdt:P31 wd:Q123480. }'), 5, 300),
    'city': (a('Q515', 'Q1549591', 'Q1637706', 'Q3957', 'Q1093829', 'Q200250', 'Q5119', 'Q174844', 'Q1520223', 'Q51929311'), 48, 4500), 'lake': (of('Q23397'), 12, 1300), 'sea': (of('Q165', 'Q9430', 'Q1322134', 'Q39594', 'Q37901'), 12, 1100),
    'island': (a('Q23442', 'Q33837', 'Q42523', 'Q1402592'), 20, 2000), 'mountain': (a('Q8502', 'Q8072', 'Q207326', 'Q159954', 'Q169358', 'Q130003'), 14, 2200),
    'landmark': (a('Q570116', 'Q11303', 'Q4989906', 'Q23413', 'Q16560', 'Q12518', 'Q12280', 'Q44539', 'Q33506', 'Q483110', 'Q2977', 'Q32815', 'Q839954', 'Q44613', 'Q179700', 'Q57821', 'Q12516', 'Q108325', 'Q41176', 'Q811979', 'Q9259', 'Q24354', 'Q153562', 'Q1021645'), 22, 2600),
    'monarch': ((kinds('k', 'Q116'), 'INCLUDE %k ?item wdt:P39 ?k.'), 26, 2200), 'politician': (who('Q82955'), 62, 3000), 'philosopher': (who('Q4964182'), 28, 1500),
    'explorer': (who('Q11900058', 'Q11631', 'Q1734662'), 9, 1200), 'war': (of('Q198', 'Q178561', 'Q188055'), 22, 2200), 'vanished-state': (of('Q3024240', 'Q48349'), 14, 1500),
    'scientist': (who('Q901', 'Q169470', 'Q593644', 'Q864503', 'Q11063', 'Q170790', 'Q2374149', 'Q350979', 'Q520549', 'Q82594', 'Q212980', 'Q18805', 'Q4773904', 'Q3621491', 'Q205375', 'Q2919046', 'Q3126128', 'Q15839134'), 34, 2600),
    'programming-language': (of('Q9143'), 3, 900), 'unit': (of('Q47574'), 5, 700), 'metal-mineral': (of('Q7946', 'Q8063', 'Q37756', 'Q11426'), 10, 1300), 'gemstone': (of('Q83437'), 3, 300),
    'chemical-element': (a('Q11344'), 5, 200), 'measuring-instrument': (of('Q2041172'), 5, 500), 'fabric': (of('Q28823', 'Q1314278'), 3, 500), 'weapon': (of('Q728'), 14, 1400),
    'phobia': (of('Q175854'), 1, 500), 'monster': (of(*CREATURES), 7, 1700), 'cryptid': (of(*CREATURES), 5, 1900), 'disease': (of('Q12136', 'Q112193867', 'Q112193769', 'Q169872'), 24, 1700), 'deity': (of('Q178885'), 7, 2200),
    'horror-film': (genre(('Q11424', 'Q24856', 'Q24862'), 'Q200092'), 10, 2400), 'sci-fi-film': (genre(('Q11424', 'Q24856', 'Q24862', 'Q202866'), 'Q471839'), 10, 2200),
    'sci-fi-book': (genre(BOOKS, 'Q24925', 'Q132311'), 4, 2200), 'fictional-villain': (role('Q6498903', 'Q290691'), 3, 1200),
    'star': (of('Q523'), 9, 1300), 'constellation': (of('Q8928', 'Q9262'), 4, 300), 'solar-system': (a('Q634', 'Q2199', 'Q3863', 'Q2537', 'Q3559', 'Q6592', 'Q1022867', 'Q121750', 'Q17362350', 'Q30014', 'Q128207', 'Q2247863', 'Q15117302', 'Q3504248', 'Q756', 'Q2179'), 22, 1800),
    'spacecraft': (of('Q40218', 'Q697175', 'Q2133344', 'Q752783', 'Q26540'), 7, 1900), 'astronaut': (who('Q11631'), 6, 1100),
    'fictional-ai': (of('Q18327510', 'Q22074483', 'Q20962530', 'Q21070568'), 2, 800), 'fictional-planet': (of('Q2775969', 'Q17480853', 'Q1659605'), 1, 700), 'fictional-alien': (of('Q89050913', 'Q99662445', 'Q89050960', 'Q22988604'), 1, 900),
    'fictional-ship': (of('Q14637321', 'Q18039177', 'Q20871196'), 1, 700), 'file-format': (of('Q235557'), 3, 900), 'cognitive-bias': (of('Q1127759', 'Q186150'), 2, 500),
    'paradox': (of('Q483372', 'Q147027'), 2, 500), 'website-app': (of('Q35127', 'Q620615', 'Q3220391'), 18, 1300), 'ai-name': (of('Q115305900', 'Q117246276', 'Q870780'), 2, 500),
    'meme-slang': (of('Q2927074'), 2, 700), 'computer': (of('Q8076', 'Q473708', 'Q19723451', 'Q56682555', 'Q55990535', 'Q3962655', 'Q22645', 'Q71266741'), 5, 1400), 'divination': (of('Q183216'), 2, 300),
}
PEOPLE = {'author', 'singer', 'artist', 'politician', 'philosopher', 'explorer', 'scientist', 'astronaut'}
TAXA = {'bird', 'fish', 'insect', 'reptile', 'mammal', 'snake', 'dinosaur', 'extinct-animal', 'australian-animal', 'mushroom'}


def ask(query: str, tries: int = 3):
    for attempt in range(tries):
        r = subprocess.run(['curl', '-sS', '-m', '75', '-A', 'word-game-list-builder/1.0', '-H', 'Accept: application/sparql-results+json',
                            'https://query.wikidata.org/sparql', '--data-urlencode', 'query=' + query], capture_output=True, text=True)
        try:
            return json.loads(r.stdout, strict=False)['results']['bindings']
        except Exception:
            error = (r.stdout or r.stderr)[:120].replace('\n', ' ')
            time.sleep(6 * (attempt + 1))
    return error


def tidy(label: str) -> str:
    return re.sub(r'\s*\([^)]*\)$', '', label).strip()


def wikidata_one(job):
    prompt, ((named, pattern), least, most) = job
    rows = ask(f'SELECT DISTINCT ?item ?links {named} WHERE {{ {pattern} ?item wikibase:sitelinks ?links. FILTER(?links >= {least}) }} ORDER BY DESC(?links) LIMIT {most}')
    if isinstance(rows, str):
        return prompt, None, rows
    ids = [r['item']['value'].split('/')[-1] for r in rows]
    # ids and names apart: asked for together, the planner reads every label there is
    common = 'UNION { ?item wdt:P1843 ?n. FILTER(LANG(?n) = "en") }' if prompt in TAXA else ''
    labels, others = {}, {}
    for at in range(0, len(ids), 500):
        names = ask(f"""SELECT ?item ?n ?main WHERE {{ VALUES ?item {{ {' '.join('wd:' + i for i in ids[at:at + 500])} }}
          {{ ?item rdfs:label ?n. FILTER(LANG(?n) IN ("en", "mul")) BIND(1 AS ?main) }} UNION {{ ?item skos:altLabel ?n. FILTER(LANG(?n) = "en") }} {common} }}""")
        if isinstance(names, str):
            return prompt, None, names
        for r in names:
            i, n = r['item']['value'].split('/')[-1], r['n']
            if 'main' in r and (n['xml:lang'] == 'en' or i not in labels):
                labels[i] = n['value']
            elif 'main' not in r:
                others.setdefault(i, []).append(n['value'])
    entries, surnames = [], set()
    for i in ids:
        label = tidy(labels.get(i, ''))
        if not usable(label):
            continue
        names = [label]
        if prompt in PEOPLE:
            last = re.sub(r',? (Jr\.?|Sr\.?|I+|IV|V)$', '', label).split(' ')[-1]
            # the best known bearer of a surname gets it
            if len(last) > 3 and last not in surnames and ' ' in label:
                surnames.add(last)
                names.append(last)
        extra = sorted({tidy(n) for n in others.get(i, [])} - {label}, key=len)
        names += [n for n in extra if usable(n) and len(n) > 2 and not n.isupper()][:12 if prompt in TAXA else 5]
        entries.append(list(dict.fromkeys(names)))
    n = len(entries)
    cut = [int(n * x) for x in (0, .08, .38, .72, 1)]
    return prompt, {t: entries[cut[i]:cut[i + 1]] for i, t in enumerate(TIERS)}, n


def wikidata(only=None) -> None:
    cache = OUT.parent.parent / 'node_modules/.cache/harvest.json'
    cache.parent.mkdir(parents=True, exist_ok=True)
    found = json.loads(cache.read_text()) if cache.exists() else {}
    jobs = [j for j in WIKIDATA.items() if (j[0] in only if only else j[0] not in found)]
    with ThreadPoolExecutor(4) as pool:
        for done in as_completed([pool.submit(wikidata_one, j) for j in jobs]):
            prompt, tiers, note = done.result()
            print(f'  {prompt}: {note}', flush=True)
            if tiers is not None:
                found[prompt] = tiers
                cache.write_text(json.dumps(found))
    write(OUT / 'wikidata.txt', {p: found[p] for p in WIKIDATA if p in found})


# ---- WordNet -----------------------------------------------------------------------------------------------------

FOOD = 'food#1 food#2 beverage#1'
ANIMALS = 'mammal#1 bird#1 reptile#1 amphibian#3 insect#1 fish#1 arachnid#1 crustacean#1 mollusk#1'
# prompt: WordNet nouns whose kinds and instances all count, as word#sense
WORDNET = {
    'fruit': 'edible_fruit#1 berry#1', 'vegetable': 'vegetable#1 herb#2', 'kitchen-thing': f'kitchen_utensil#1 tableware#1 kitchen_appliance#1 cutlery#1 cookware#1 glassware#1 stove#1 {FOOD}',
    'breakfast': FOOD, 'pizza-topping': 'vegetable#1 meat#1 cheese#1 herb#2 spice#2 edible_fruit#1 seafood#1 sauce#1', 'clothing': 'clothing#1 footwear#1 headdress#1', 'furniture': 'furniture#1',
    'cheese': 'cheese#1', 'herb-spice': 'herb#2 spice#2 flavorer#1', 'ice-cream': 'edible_fruit#1 nut#1 candy#1 spice#2 ice_cream#1 liqueur#1 cookie#1', 'dessert': 'dessert#1 cake#3 pastry#1 pudding#1 sweet#3 cookie#1 pie#1',
    'tool': 'tool#1 utensil#1 hand_tool#1 power_tool#1 cutter#6', 'bird': 'bird#1', 'tree': 'tree#1', 'insect': 'insect#1', 'sea-creature': 'fish#1 aquatic_mammal#1 crustacean#1 mollusk#1 echinoderm#1 coelenterate#1 sponge#4 sea_turtle#1 seabird#1 worm#1',
    'dog-breed': 'dog#1', 'flower': 'flower#1 flower#2 wildflower#1', 'fish': 'fish#1 food_fish#1', 'reptile': 'reptile#1', 'horse-breed': 'horse#1', 'mushroom': 'fungus#1', 'gemstone': 'jewel#1 transparent_gem#1 opaque_gem#1',
    'musical-instrument': 'musical_instrument#1', 'job': 'worker#1 professional#1 skilled_worker#1 entertainer#1 leader#1 creator#2 expert#1 merchant#1 serviceman#1 scientist#1 official#2 educator#1 athlete#1', 'sport': 'sport#1 athletic_game#1 martial_art#1',
    'table-game': 'board_game#1 card_game#1 parlor_game#1 table_game#1 game_of_chance#1', 'dance': 'dancing#1 dance#1', 'hobby': 'sport#1 dancing#1 pastime#1 art#1 game#1 handicraft#1 craft#1', 'transport': 'vehicle#1 public_transport#1 horse#1',
    'school-item': 'furniture#1 writing_implement#1 stationery#1 book#2 sports_equipment#1 musical_instrument#1 educator#1', 'hand-tool': 'hand_tool#1 cutter#6 kitchen_utensil#1 hammer#2 garden_tool#1', 'music-genre': 'music_genre#1', 'headwear': 'headdress#1',
    'festival': 'holiday#2 festival#1', 'capital-city': 'national_capital#1', 'river': 'river#1', 'language': 'natural_language#1 artificial_language#1', 'currency': 'monetary_unit#1', 'metal-mineral': 'metallic_element#1 mineral#1 rock#2 alloy#1',
    'unit': 'unit_of_measurement#1', 'body-part': 'body_part#1 bone#1 muscle#1 organ#1 tissue#1 gland#1', 'island': 'island#1', 'mountain': 'mountain#1', 'scientist': 'scientist#1', 'weather': 'weather#1 atmospheric_phenomenon#1 wind#1 precipitation#3 storm#1 cloud#2',
    'machine': 'machine#1 motor#1 home_appliance#1 motor_vehicle#1 electronic_device#1 computer#1 power_tool#1 mechanism#5 aircraft#1', 'made-of-glass': 'glassware#1 glass#2 bottle#1 lens#1 optical_instrument#1 mirror#1 window#1', 'has-a-battery': 'electronic_device#1 electronic_equipment#1 motor_vehicle#1',
    'office': 'furniture#1 writing_implement#1 stationery#1 electronic_equipment#1 computer#1', 'made-of-metal': 'tool#1 cutlery#1 hardware#3 weapon#1 fastener#1 cookware#1 vehicle#1 coin#1 jewelry#1 chain#3', 'material': 'material#1 fabric#1 metal#1 plastic#1 building_material#1 wood#1',
    'measuring-instrument': 'measuring_instrument#1', 'chemical-element': 'chemical_element#1', 'made-of-wood': 'furniture#1 stringed_instrument#1 woodwind#1 tree#1 stick#1 wood#1 boat#1', 'made-of-plastic': 'container#1 plaything#1 kitchen_utensil#1', 'construction-site': 'tool#1 building_material#1 fastener#1',
    'phobia': 'phobia#1', 'monster': 'imaginary_being#1 mythical_being#1 monster#1 spirit#4', 'underground': 'rock#2 mineral#1 metallic_element#1 root_vegetable#1 worm#1 rodent#1', 'poisonous': 'poison#1 poisonous_plant#1 viper#1 toxin#1 spider#1 scorpion#3 elapid#1',
    'sea-floor': 'crustacean#1 mollusk#1 echinoderm#1 coelenterate#1 alga#1 worm#1 flatfish#1 rock#2', 'nocturnal-animal': 'owl#1 bat#1 moth#1 rodent#1 marsupial#1 viverrine#1 lemur#1', 'graveyard': 'flower#1 tree#1 rock#2 bird#1',
    'star': 'star#1 star#3', 'constellation': 'constellation#2', 'solar-system': 'planet#1 satellite#3 asteroid#1 comet#1', 'in-space': 'celestial_body#1 spacecraft#1 constellation#2 galaxy#3 radiation#1', 'computing-term': 'software#1 computer#1 data_structure#1 computer_hardware#1 programming_language#1 computer_code#1 memory_device#1 data#1',
    'physics-term': 'elementary_particle#1 physical_phenomenon#1 fundamental_quantity#1 energy#1 force#2 motion#3 unit_of_measurement#1', 'soup': 'soup#1 stew#2', 'sauce': 'sauce#1 condiment#1 dip#4 spread#5', 'bread': 'bread#1 bun#1', 'pasta': 'pasta#2', 'soft-drink': 'beverage#1-alcohol#1', 'alcoholic-drink': 'alcohol#1',
    'sweet': 'sweet#3 candy#1 chocolate#2', 'colour': 'chromatic_color#1 achromatic_color#1', 'toy': 'plaything#1 game#1 ball#1', 'bathroom': 'toiletry#1 soap#1 plumbing_fixture#1 towel#1 medicine#2', 'bedroom': 'furniture#1 bedclothes#1 clothing#1 footwear#1 lamp#1', 'footwear': 'footwear#1 footwear#2 hosiery#1',
    'mammal': 'mammal#1', 'snake': 'snake#1', 'australian-animal': 'marsupial#1 monotreme#1 parrot#1 kangaroo#1', 'african-animal': 'antelope#1 monkey#1 viverrine#1 big_cat#1 ape#1 lemur#1', 'rainforest': 'monkey#1 ape#1 parrot#1 insect#1 frog#1 snake#1 spider#1 fern#1 vine#1 orchid#1 tree#1', 'cat-breed': 'cat#1', 'house-plant': 'flower#1 succulent#1 fern#1 herb#1 orchid#1',
    'crop': 'edible_fruit#1 vegetable#1 grain#2 herb#2 nut#1 cereal#1 legume#1', 'dinosaur': 'dinosaur#1 pterosaur#1 plesiosaur#1 ichthyosaur#1', 'farm': 'domestic_animal#1 farm_machine#1 grain#2 vegetable#1 edible_fruit#1 livestock#1 poultry#1', 'pet': 'dog#1 cat#1 rodent#1 parrot#1 lizard#1 snake#1 turtle#2 fish#1 rabbit#1 horse#1 spider#1',
    'can-fly': 'bird#1 insect#1 bat#1 aircraft#1 spacecraft#1', 'band': '', 'artist': 'artist#1', 'author': 'writer#1', 'singer': 'singer#1', 'school-subject': 'discipline#1 natural_language#1 sport#1', 'science-field': 'discipline#1 science#1',
    'country': 'country#2', 'city': 'city#1 town#1', 'lake': 'lake#1', 'sea': 'sea#1 bay#1 gulf#1 ocean#1', 'monarch': 'sovereign#1', 'politician': 'politician#1 politician#2 head_of_state#1', 'war': 'war#1 battle#1', 'philosopher': 'philosopher#1', 'explorer': 'explorer#1 astronaut#1',
    'invention': 'device#1 machine#1 vehicle#1 home_appliance#1 equipment#1 tool#1 medicine#2', 'has-wheels': 'wheeled_vehicle#1', 'makes-noise': f'{ANIMALS} musical_instrument#1 motor_vehicle#1 alarm#2 machine#1 home_appliance#1 aircraft#1 gun#1 noise#1', 'plugs-in': 'home_appliance#1 electronic_device#1 electronic_equipment#1 lamp#1 computer#1 power_tool#1',
    'floats': 'vessel#2 aquatic_bird#1 balloon#1 cloud#2 wood#1', 'round': 'ball#1 edible_fruit#1 wheel#1 coin#1 planet#1 dish#1', 'sharp': 'edge_tool#1 cutter#6 weapon#1 pin#1 cactus#1', 'cold': 'frozen_dessert#1 beverage#1 ice#1 snow#1 ice_cream#1', 'hospital': 'medical_instrument#1 medicine#2 doctor#1 nurse#1 disease#1 injury#1 furniture#1 health_professional#1 bandage#1',
    'fabric': 'fabric#1', 'weapon': 'weapon#1', 'shape': 'plane_figure#1 solid#3', 'disease': 'disease#1 disorder#1 illness#1 injury#1 symptom#1 defect#1', 'crime': 'crime#1', 'deity': 'deity#1', 'haunted-house': 'spirit#4 furniture#1 spider#1 rodent#1 bat#1 monster#1', 'disaster': 'calamity#1 storm#1 epidemic#1',
    'cryptid': 'mythical_being#1 imaginary_being#1', 'smells-bad': 'body_waste#1 cheese#1', 'cave': 'rock#2 mineral#1 bat#1 spider#1 insect#1', 'emotion': 'feeling#1 emotion#1', 'pirate-ship': 'sail#1 gun#1 sword#1 mast#1 rope#1', 'maths-term': 'mathematics#1 plane_figure#1 solid#3 function#1 number#2 mathematical_statement#1 calculation#1 statistic#1 geometry#1',
    'computer': 'computer#1', 'ism': '*ism', 'glows': 'lamp#1 star#1 light_source#1', 'divination': 'divination#1', 'landmark': 'tower#1 bridge#1',
}
# too vague to be an answer, or odd as one
NOT_ANSWERS = re.compile(r'^(genus|family|order|class|suborder|subfamily|phylum) |\b(organism|prism|astigmatism)$', re.I)


def wordnet(root: Path) -> None:
    from wordfreq import zipf_frequency
    words, kids, senses = {}, {}, {}
    for line in (root / 'data.noun').open(encoding='latin-1'):
        if line.startswith(' '):
            continue
        f = line.split(' | ')[0].split(' ')
        n = int(f[3], 16)
        words[f[0]] = [re.sub(r'\(\w+\)$', '', w) for w in f[4:4 + 2 * n:2]]
        rest = f[4 + 2 * n + 1:]
        for i in range(0, len(rest) - 3, 4):
            if rest[i] in ('@', '@i') and rest[i + 2] == 'n':
                kids.setdefault(rest[i + 1], []).append(f[0])
    for line in (root / 'index.noun').open():
        if not line.startswith(' '):
            f = line.split()
            senses[f[0]] = f[-int(f[2]):]

    def under(name: str) -> set:
        word, _, sense = name.partition('#')
        if word not in senses or len(senses[word]) < int(sense):
            print('  no such sense:', name)
            return set()
        seen, todo = set(), [senses[word][int(sense) - 1]]
        while todo:
            at = todo.pop()
            if at not in seen:
                seen.add(at)
                todo += kids.get(at, [])
        return seen

    found = {}
    for prompt, spec in WORDNET.items():
        if spec == '*ism':
            ids = {i for i, w in words.items() if any(x.endswith('ism') for x in w)}
        else:
            ids = set()
            for part in spec.split():
                add, *drop = part.split('-') if '#1-' in part else [part]
                ids |= under(add)
                for d in drop:
                    ids -= under(d)
        tiers = {t: [] for t in TIERS}
        for i in sorted(ids):
            names = [n for n in (w.replace('_', ' ') for w in words[i]) if usable(n) and not NOT_ANSWERS.search(n) and (spec != '*ism' or n.endswith('ism'))]
            if names:
                best = max(zipf_frequency(n, 'en') for n in names)
                tiers['likely' if best >= 4 else 'uncommon' if best >= 3.1 else 'rare' if best >= 1.9 else 'strange'].append(names)
        found[prompt] = tiers
    write(OUT / 'wordnet.txt', found)


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    if sys.argv[2:3] != ['wordnet']:
        wikidata(set(sys.argv[3:]) or None)
    if sys.argv[2:3] != ['wikidata']:
        wordnet(Path(sys.argv[1]))
