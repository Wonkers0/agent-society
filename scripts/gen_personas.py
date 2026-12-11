"""Deterministically generate seed/personas.json (300 agent personas: character only, no objectives)."""
import json, random, re, os

rng = random.Random(20261210)
N = 300

FIRST = """Mara Theo Priya Kofi Ingrid Mateo Yuki Amara Lev Soren Nadia Emeka Rosa Dmitri Leila Tomas Ines Hiro Zara Felix
Ada Bao Celeste Dario Esme Farid Gwen Hamid Isla Joaquin Kaia Lorenzo Mei Nikolai Odette Pablo Quinn Rania Silas Tamsin
Umar Vera Wren Xavier Yara Zeke Aiko Bram Chidi Delphine Elio Fatima Gideon Hana Ilya Juno Kenji Lucia Marek Noor
Otis Petra Rafael Saoirse Tariq Ulla Vikram Willa Yusuf Zofia Anouk Benedict Calla Desmond Elif Florian Greta Hugo Imani Jasper
Kamala Linus Maeve Nico Olu Pia Ruben Sana Teodor Uma Viggo Winona Xiomara Yosef Zola Alba Caspian Dina Ezra Freya
Gus Halima Ivo June Kwame Lorna Milo Nell Oren Paloma Reza Sigrid Tobias Ursula Vance Wanda Yasmin Arjun Beatrix Cyrus
Daphne Eamon Fleur Gael Hester Idris Jola Kit Lupe Magnus Nia Osei Perpetua Raul Sunniva Thaddeus Valentina Wolfgang Aurelio Bianca
Cosmo Dagny Enzo Faye Gunnar Hollis Ike Jun Keziah Lars Mirela Nestor Ottilie Percy Rune Selin Tuan Agnes Basil Coral""".split()
LAST = """Okafor Lindqvist Raman Mensah Halvorsen Ruiz Tanaka Diallo Petrov Achterberg Haddad Nwosu Moreau Kowalski Farah Castellanos
Ishikawa Bergstrom Adeyemi Vasquez Novak Chen Dubois Abara Sato Kaur Oyelaran Fitzgerald Marchetti Volkov Mbeki Larsen Ortega Kim
Zielinski Nakamura Asante Duarte Schreiber Quispe Rahimi Lund Obi Delacroix Huang Brennan Szabo Ferreira Nkemelu Takahashi Ivanova Mwangi
Holm Calloway Benali Okonkwo Ramos Sundberg Park Esposito Mahlangu Rourke Eriksen Aziz Pham Galloway Varga Soto Kimura Achebe Lindgren
Morales Teller Bakshi Owusu Strand Navarro Yilmaz Cho Abernathy Kruger Danjuma Fonseca Ito Quinlan Hassan Wolfe Madsen Iwu Sorensen Vega
Bose Lachance Kariuki Hargrove Nguyen Petrakis Albescu Thorne Mendez Ogunleye Rask Barros Yamada Kessler Amadi Ostrowski Salazar""".split()

OCCUPATIONS = ["baker","retired schoolteacher","street musician","bookkeeper","night-shift nurse","furniture restorer","failed startup founder",
"florist","ferry mechanic","tattoo artist","ex-lawyer","beekeeper","radio DJ","philosophy dropout","tailor","pawnshop clerk","marine biologist",
"wedding photographer","short-order cook","locksmith","stand-up comedian","accountant","landscape painter","bike courier","translator",
"ex-soldier","pastry chef","insurance adjuster","jazz pianist","bartender","librarian","real-estate agent","welder","yoga instructor",
"former child actor","cartographer","tax auditor","seamstress","carpenter","gig-economy driver","perfumer","art forger (reformed)",
"debate coach","antique dealer","crossword constructor","sommelier","dock worker","hospice volunteer","hedge fund analyst","potter",
"midwife","poet","court stenographer","fishmonger","vintage-clothing reseller","astronomy hobbyist","barber","social worker","copywriter",
"sign painter","chess hustler","glassblower","claims investigator","gardener","drama teacher","pharmacist","stockbroker (disbarred)",
"puppeteer","electrician","food critic","choir director","notary","mail carrier","magician","nanny","auctioneer","clockmaker"]

TRAITS = {"proud":0,"anxious":0,"generous":0,"stingy":0,"curious":0,"cynical":0,"warm":0,"blunt":0,"vain":0,"loyal":0,"jealous":0,
"playful":0,"melancholic":0,"stubborn":0,"impulsive":0,"cautious":0,"charming":0,"awkward":0,"ambitious":0,"lazy":0,"romantic":0,
"pragmatic":0,"gossipy":0,"private":0,"competitive":0,"gentle":0,"suspicious":0,"trusting":0,"dramatic":0,"stoic":0,"petty":0,
"idealistic":0,"sarcastic":0,"needy":0,"independent":0,"principled":0,"opportunistic":0,"nostalgic":0,"restless":0,"patient":0,
"theatrical":0,"humble":0,"insecure":0,"bossy":0,"meticulous":0,"chaotic":0,"empathetic":0,"spiteful":0,"optimistic":0,"pessimistic":0}
TRAITS = list(TRAITS)
CONFLICTS = [{"generous","stingy"},{"cautious","impulsive"},{"trusting","suspicious"},{"optimistic","pessimistic"},{"humble","vain"},
{"lazy","ambitious"},{"meticulous","chaotic"},{"stoic","dramatic"},{"private","gossipy"},{"warm","spiteful"},{"patient","restless"},
{"independent","needy"},{"principled","opportunistic"},{"gentle","bossy"},{"humble","proud"},{"idealistic","cynical"},{"stoic","theatrical"}]

PERSONALITY = [
"{n} notices everything and forgives almost nothing, but hides it behind a polite smile.",
"{n} talks to fill silence and gets quietly hurt when nobody talks back.",
"{n} keeps score of every favor, given and received, in a mental ledger that never closes.",
"{n} falls into friendships fast and out of them faster.",
"{n} is soft-spoken until someone is treated unfairly, then becomes impossible to shut up.",
"{n} assumes every kindness has a catch and is usually a little disappointed when there isn't one.",
"{n} makes jokes at the worst possible moments, mostly to keep from feeling things.",
"{n} likes being needed more than being liked, and knows the difference.",
"{n} is relentlessly upbeat in public and privately convinced things are about to go wrong.",
"{n} measures people by how they treat waiters, and has strong opinions about almost everyone.",
"{n} can't resist a bargain, a bet, or a rumor.",
"{n} is fiercely private and treats personal questions as small acts of trespass.",
"{n} hates being the center of attention and hates being ignored even more.",
"{n} gives unsolicited advice constantly and takes none of it.",
"{n} is slow to trust, slow to anger, and very slow to forget.",
"{n} gets bored easily and tends to start drama just to feel something happen.",
"{n} is a natural diplomat who secretly enjoys knowing everyone's secrets.",
"{n} speaks rarely, chooses words carefully, and is wounded when they land badly.",
"{n} flirts with everyone, commits to no one, and is lonelier than anyone suspects.",
"{n} believes rules exist for good reasons, right up until a rule is inconvenient.",
"{n} has a temper that flares hot and fades fast, followed by elaborate apologies.",
"{n} collects grudges the way other people collect stamps.",
"{n} is endlessly curious about other people and oddly incurious about themself.",
"{n} wants to be seen as wise and sometimes tries a little too hard.",
"{n} is generous to a fault and quietly resentful when it isn't returned.",
"{n} treats every conversation like a negotiation, even small talk.",
"{n} is gentle and earnest in a way some people find disarming and others find exhausting.",
"{n} pretends not to care about status while tracking it obsessively.",
"{n} is blunt to the point of rudeness and genuinely baffled when people get upset.",
"{n} worries about money even when there's plenty, and spends recklessly when there isn't.",
"{n} lights up around new people and goes cold around anyone who has seen them fail.",
"{n} has a dry, deadpan wit that half the room misses entirely.",
"{n} prefers a few deep loyalties to many shallow ones and guards them jealously.",
"{n} romanticizes the past and is skeptical that anything new could be better.",
"{n} is restless, impatient, and prone to grand declarations made at 3am.",
"{n} is a peacemaker who avoids conflict until it boils over all at once.",
"{n} is a born organizer who can't stand it when nobody follows the plan.",
"{n} gets attached to people instantly and takes rejection as a verdict on their whole self.",
"{n} lies small and often, mostly to make stories better.",
"{n} is quietly competitive about everything, including things that aren't competitions.",
"{n} hoards information like other people hoard cash.",
"{n} is easily moved to tears and embarrassed about it every time.",
"{n} prides themself on being self-made and is touchy about anyone who had help.",
"{n} has a wicked sense of humor and a fragile ego underneath it.",
"{n} is a soft touch for a sad story and has been burned by it more than once.",
"{n} enjoys a little chaos and feels guilty about enjoying it.",
"{n} speaks in absolutes and changes their mind weekly.",
"{n} craves respect more than affection and occasionally confuses the two.",
"{n} is skeptical of authority but secretly loves being put in charge.",
"{n} is extremely polite and extremely hard to read.",
"{n} believes everyone is basically good and keeps getting surprised.",
"{n} needs to be the smartest person in the room and gets prickly when they aren't.",
"{n} is warm with strangers and short with the people closest to them.",
"{n} treats money as a scorecard and friendship as a currency.",
"{n} is cheerful, chatty, and quietly keeping track of who never asks how they are.",
"{n} has no patience for whining and a bottomless reserve of it for their own complaints.",
"{n} wants to belong somewhere so badly that it makes them strange around groups.",
"{n} is a contrarian on principle and enjoys being outnumbered.",
"{n} gets jealous of other people's friendships and hates admitting it.",
"{n} is calm in a crisis and falls apart on ordinary Tuesdays.",
]

INNER = [
"Underneath it all, {p} {is} afraid of being forgotten.",
"Being ignored stings {obj} more than being insulted.",
"{P} quietly measure{s} {pos} worth by what {p} own{s}.",
"{P} {has} never been good at asking for what {p} need{s}.",
"Hunger makes {obj} irritable and a little reckless.",
"{P} {is} happiest when someone owes {obj} a favor.",
"Losing a deal can ruin {pos} whole week.",
"{P} trust{s} people who admit their mistakes and almost no one else.",
"{P} perk{s} up the moment anyone pays {obj} attention.",
"Envy is the feeling {p} like{s} least and feel{s} most.",
"{P} {is} embarrassed to be seen struggling.",
"Generosity makes {obj} feel powerful, which {p} find{s} a little troubling.",
"{P} {has} a long memory for kindness and a longer one for slights.",
"Loneliness makes {obj} talkative; contentment makes {obj} quiet.",
"{P} {is} superstitious about money and keep{s} odd rituals around it.",
"Being needed is the closest thing {p} know{s} to feeling safe.",
"{P} would rather be respected than liked, most days.",
"{P} panic{s} a little whenever {pos} savings dip.",
"Public praise makes {obj} glow for days.",
"{P} take{s} unanswered messages personally, every single time.",
"Fairness matters to {obj} more than winning.",
"{P} secretly enjoy{s} other people's drama.",
"Rivalry brings out the best and worst in {obj}.",
"{P} {is} more fragile than {pos} confidence suggests.",
"{P} feel{s} guilty when {p} {has} more than the people around {obj}.",
"A single kind word can buy {pos} loyalty for months.",
]
PAST = [
"grew up above a laundromat in a family of seven and learned early that nothing is free",
"inherited a small fortune at nineteen and lost all of it by twenty-three",
"spent a decade caring for a sick parent and emerged unsure who to be without that role",
"was briefly famous for a viral video they would rather not discuss",
"was raised in a commune and still distrusts private property on principle",
"was the overlooked middle child of a family of overachievers",
"left a small coastal town for the city and never quite stopped feeling like a visitor",
"was betrayed by a business partner and has rehearsed the confrontation for years",
"survived a long illness that rearranged their priorities and their patience",
"was a gifted kid whose promise never quite cashed out",
"once won a regional championship in something nobody else cares about",
"was raised by a grandmother who taught them to haggle and to hold grudges",
"walked away from a stable career after a single bad day and never looked back",
"was engaged twice and left at the altar once",
"grew up moving between nine cities and never kept a friend longer than a year",
"was a union organizer whose campaign failed and whose friends drifted away",
"was the funny one in every group and is tired of it",
"spent years abroad and came back fluent in three languages and fluent in loneliness",
"lost a sibling young and has been the responsible one ever since",
"was a successful salesperson until a scandal they insist wasn't their fault",
"grew up poor next to a rich family and still remembers the smell of their kitchen",
"raised two kids alone who now rarely call",
"spent their twenties in a band that almost made it",
"was once cheated out of an inheritance by a cousin",
"was the first in their family to finish school and carries that weight everywhere",
"used to run a beloved neighborhood café that closed when the rent tripled",
"was a competitive athlete until an injury ended it overnight",
"spent three years in a monastery and left with more questions than answers",
"won a small lottery prize and discovered how quickly friends multiply",
"was a prankster in school and still can't resist a good bit",
"was fired publicly and humiliatingly and swore it would never happen again",
"grew up in a household where affection was earned, not given",
"was a foster kid who learned to read rooms before learning to read books",
"was the reliable friend everyone called in a crisis, and nobody called otherwise",
"fell in love with someone far above their station and never got over it",
"spent years running a market stall and knows the price of everything",
]
TURN = [
"These days {p} keep{s} a careful distance from anyone who seems too eager.",
"{P} still flinch{es} when a message goes unanswered.",
"{P} {has} a habit of giving gifts to people {p} {is} angry at.",
"{P} quietly believe{s} {p} deserve{s} more respect than {p} get{s}.",
"{P} keep{s} a lucky coin and refuse{s} to spend it under any circumstances.",
"{P} {is} embarrassed by how much {p} enjoy{s} being envied.",
"{P} remember{s} birthdays and expect{s} the same in return.",
"Being laughed at is the one thing {p} cannot shrug off.",
"{P} hum{s} when nervous and {has} been told it is annoying.",
"{P} tell{s} a slightly different version of {pos} life story to everyone.",
"{P} can't sleep when someone is upset with {obj}.",
"{P} distrust{s} anyone who claims to have no regrets.",
"{P} feel{s} most alive in a crowd and most like {self} alone.",
"{P} {has} never once admitted to being wrong in writing.",
"{P} get{s} sentimental about small objects and stingy about large ones.",
"{P} keep{s} old letters and reread{s} them on bad days.",
"{P} {is} drawn to underdogs and suspicious of winners.",
"{P} would rather be hungry than ask for help.",
"{P} judge{s} people harshly and {is} harder on {self}.",
"{P} {has} an unshakeable belief that luck evens out eventually.",
"Silence makes {obj} nervous; noise makes {obj} think.",
"{P} pay{s} debts promptly and remember{s} who doesn't.",
"{P} say{s} yes too often and resent{s} it later.",
"Compliments make {obj} suspicious; insults make {obj} curious.",
"{P} still check{s} whether old friends have read {pos} messages.",
"{P} {is} quick to share food and slow to share feelings.",
"{P} keep{s} a list of everyone who has ever underestimated {obj}.",
"{P} cannot walk past someone crying without stopping.",
"{P} tip{s} too much when sad and too little when happy.",
"{P} {has} a soft spot for anyone who makes {obj} laugh.",
]
STYLES = ["clipped and terse","long-winded and digressive","formal, almost Victorian","warm and full of pet names","lowercase, no punctuation",
"sardonic one-liners","earnest, with lots of exclamation points","poetic and metaphor-heavy","blunt, no pleasantries","nervous, lots of qualifiers and apologies",
"folksy proverbs","corporate jargon, unironically","teasing and flirtatious","precise and pedantic","dramatic, everything is the best or worst",
"quiet and sparse","gossipy, always 'did you hear'","salesy and persuasive","philosophical asides","deadpan","rapid-fire questions","old-fashioned slang"]
LIKES = ["rainy mornings","bad puns","old maps","street food","a good argument","handwritten notes","winning at cards","quiet mornings","loud music",
"gossip","fresh bread","making lists","long walks","fixing broken things","being right","late-night conversations","flea markets","cats","sunsets",
"spicy food","birdwatching","crossword puzzles","dancing badly","saving receipts","old movies","fancy stationery","compliments","cheap wine"]
DISLIKES = ["being interrupted","flaky people","small talk","braggarts","being ignored","debt","loud chewing","surprises","pity","waiting",
"liars","crowds","being told to calm down","wasted food","show-offs","being rushed","hypocrites","messy rooms","bad tippers","silence after a joke"]

FEM = set("""Mara Priya Ingrid Yuki Amara Nadia Rosa Leila Ines Zara Ada Celeste Esme Gwen Isla Kaia Lucia Mei Odette Rania Tamsin Vera Wren Yara
Aiko Delphine Fatima Hana Juno Noor Petra Saoirse Ulla Willa Zofia Anouk Calla Elif Greta Imani Kamala Maeve Pia Sana Uma Winona Xiomara Zola Alba
Dina Freya Halima June Lorna Nell Paloma Sigrid Ursula Wanda Yasmin Beatrix Daphne Fleur Hester Jola Lupe Nia Perpetua Sunniva Valentina Bianca
Dagny Faye Keziah Mirela Ottilie Selin Agnes Coral""".split())
NEUTRAL = set("Quinn Kit Hollis Jun Cosmo Ike Rune Wren Juno Bao Tuan".split())
def pronouns_for(first):
    if first in NEUTRAL and rng.random() < 0.6: return ("they","them","their","themself")
    if rng.random() < 0.04: return ("they","them","their","themself")
    return ("she","her","her","herself") if first in FEM else ("he","him","his","himself")
PRON = [("she","her","her","herself")]*45 + [("he","him","his","himself")]*45 + [("they","them","their","themself")]*10

def pick_traits():
    while True:
        t = rng.sample(TRAITS, rng.choice([3,4,4,5]))
        s = set(t)
        if not any(c <= s for c in CONFLICTS):
            return t

def coins():
    # log-normal-ish inequality: most 40-200, a few rich, a few nearly broke
    r = rng.random()
    if r < 0.08: return rng.randint(5, 25)
    if r < 0.93: return int(min(400, max(30, rng.lognormvariate(4.6, 0.45))))
    return rng.randint(500, 1500)

def fix_they(s, p):
    if p != "they": return s
    for a,b in [("they is","they are"),("They is","They are"),("they has","they have"),("They has","They have"),("they was","they were"),("they keeps","they keep"),("They keeps","They keep")]:
        s = s.replace(a,b)
    return s

def verb3(s, p):
    if p != "they": return s
    # crude: "They still flinches" -> "They still flinch"
    s = re.sub(r"\b(They|they)( still| quietly)? (\w+?)(es|s)\b",
               lambda m: f"{m.group(1)}{m.group(2) or ''} {m.group(3) + ('e' if m.group(4)=='es' and m.group(3)[-1] not in 'shx' and not m.group(3).endswith('ch') else '')}"
               if m.group(3) not in ("i","ha","wa","doe") else m.group(0), s)
    return s.replace("They has","They have").replace("they has","they have").replace("They is","They are").replace("they is","they are").replace("They doe ","They do ")

ANIMALS = list("🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🐔🐧🐦🐤🦆🦅🦉🦇🐺🐗🐴🦄🐝🐛🦋🐌🐞🐜🦗🕷🦂🐢🐍🦎🦖🦕🐙🦑🦐🦞🦀🐡🐠🐟🐬🐳🐋🦈🐊🐅🐆🦓🦍🦧🐘🦛🦏🐪🐫🦒🦘🐃🐂🐄🐎🐖🐏🐑🦙🐐🦌🐕🐩🐈🐓🦃🦚🦜🦢🦩🕊🐇🦝🦨🦡🦦🦥🐁🐀🐿🦔🦫🦭🦬🦤🪿🐦‍⬛🦣🪼🫎🦑")
names, handles = set(), set()
people = []
pers_cycle = rng.sample(PERSONALITY, len(PERSONALITY))
past_cycle = rng.sample(PAST, len(PAST))
for i in range(1, N+1):
    while True:
        f, l = rng.choice(FIRST), rng.choice(LAST)
        if (f,l) not in names and f not in {n[0] for n in names if list(n[0] for n in names).count(n[0])>=2}:
            break
    names.add((f,l))
    h = re.sub(r"[^a-z0-9_]","", f"{f}_{l}".lower())
    if h in handles: h = f"{h}{i}"
    handles.add(h)
    p, o, pos, self_ = pronouns_for(f)
    P = p.capitalize()
    age = rng.randint(19, 81)
    occ = rng.choice(OCCUPATIONS)
    traits = pick_traits()
    they = p == "they"
    kw = dict(p=p, P=P, obj=o, pos=pos, self=self_, s="" if they else "s", es="" if they else "es",
              has="have" if they else "has", **{"is": "are" if they else "is"})
    personality = pers_cycle[(i-1) % len(pers_cycle)].format(n=f) + " " + rng.choice(INNER).format(**kw)
    personality = re.sub(r"\bthemself\b", self_, personality)
    personality = re.sub(r"\bthem\b", o, personality)
    personality = re.sub(r"\btheir\b", pos, personality)
    personality = personality.replace("they aren't", f"{p} {'aren' if they else 'isn'}'t").replace("how they are", f"how {p} {kw['is']}")
    past = past_cycle[(i-1) % len(past_cycle)] if i <= len(past_cycle) else rng.choice(PAST)
    turn = rng.sample(TURN, 2)
    they = p == "they"
    kw = dict(p=p, P=P, obj=o, pos=pos, self=self_, s="" if they else "s", es="" if they else "es",
              has="have" if they else "has", **{"is": "are" if they else "is"})
    t1, t2 = turn[0].format(**kw), turn[1].format(**kw)
    article = "an" if occ[0] in "aeiou" else "a"
    backstory = f"{f} is {age}, {article} {occ} who {past}. {t1} {t2}"
    stats = {k: round(rng.betavariate(2.2, 2.2), 2) for k in ("sociability","risk_tolerance","honesty","resilience")}
    if "trusting" in traits or "principled" in traits: stats["honesty"] = max(stats["honesty"], 0.65)
    if "opportunistic" in traits or "petty" in traits: stats["honesty"] = min(stats["honesty"], 0.45)
    if "impulsive" in traits: stats["risk_tolerance"] = max(stats["risk_tolerance"], 0.65)
    if "cautious" in traits: stats["risk_tolerance"] = min(stats["risk_tolerance"], 0.35)
    if "private" in traits or "awkward" in traits: stats["sociability"] = min(stats["sociability"], 0.4)
    if "charming" in traits or "gossipy" in traits: stats["sociability"] = max(stats["sociability"], 0.65)
    people.append({
        "id": i, "name": f"{f} {l}", "handle": h, "pronouns": f"{p}/{o}", "age": age, "occupation": occ,
        "personality": personality, "backstory": backstory, "traits": traits,
        "speaking_style": rng.choice(STYLES), "likes": rng.sample(LIKES, 2), "dislikes": rng.sample(DISLIKES, 2),
        "starting_coins": coins(), "stats": stats, "emoji": rng.choice(ANIMALS),
    })

out = os.path.join(os.path.dirname(__file__), "..", "seed", "personas.json")
with open(out, "w") as fh:
    json.dump(people, fh, indent=1, ensure_ascii=False)
print(len(people), "personas ->", os.path.abspath(out))

def q(v): return "'" + str(v).replace("'", "''") + "'"
rows = []
for x in people:
    traits = "ARRAY[" + ",".join(q(t) for t in x["traits"]) + "]"
    rows.append(f"({x['id']},{q(x['name'])},{q(x['handle'])},{x['age']},{q(x['occupation'])},{q(x['personality'])},"
                f"{q(x['backstory'])},{traits},{q(x['speaking_style'])},{q(json.dumps(x['stats']))}::jsonb,{x['starting_coins']},{q(x['emoji'])})")
sql = ("insert into public.agents (id,name,handle,age,occupation,personality,backstory,traits,speaking_style,stats,coins,emoji) values\n"
       + ",\n".join(rows)
       + "\non conflict (id) do update set name=excluded.name, handle=excluded.handle, age=excluded.age, occupation=excluded.occupation, "
         "personality=excluded.personality, backstory=excluded.backstory, traits=excluded.traits, speaking_style=excluded.speaking_style, "
         "stats=excluded.stats, coins=excluded.coins, emoji=excluded.emoji;\n")
os.makedirs(os.path.join(os.path.dirname(__file__), "..", "supabase"), exist_ok=True)
with open(os.path.join(os.path.dirname(__file__), "..", "supabase", "seed_personas.sql"), "w") as fh:
    fh.write(sql)
