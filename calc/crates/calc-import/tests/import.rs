//! O importador em XMLs pequenos escritos à mão e no personagem real de `oracle/builds/squire.xml`.
use calc_import::{build_from_code, build_from_xml, import_xml, xml};

const SMALL: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding2>
	<Build ascendClassName="Titan" characterLevelAutoMode="false" className="Warrior" level="42" mainSocketGroup="2">
		<PlayerStat stat="Life" value="999"/>
	</Build>
	<Tree activeSpec="2">
		<Spec title="velha" nodes="1,2,3" treeVersion="0_5" classId="6" ascendClassId="1"/>
		<Spec title="nova" nodes="10,20,30,40" treeVersion="1_0" classId="6" ascendClassId="1" masteryEffects="">
			<URL>https://example.invalid/</URL>
			<WeaponSet1 nodes="30"/>
			<WeaponSet2 nodes="40"/>
			<Sockets>
				<Socket nodeId="20" itemId="3"/>
				<Socket nodeId="99" itemId="4"/>
			</Sockets>
			<Overrides>
				<AttributeOverride strNodes="10" dexNodes="20, 777" intNodes=""/>
			</Overrides>
		</Spec>
	</Tree>
	<Items activeItemSet="1">
		<Item id="1">
			Rarity: RARE
Doom &amp; Gloom
Leather Vest
+10 to maximum Life
			<ModRange id="1" range="0.5"/>
		</Item>
		<Item id="2">
			Rarity: NORMAL
Wooden Club
		</Item>
		<Item id="3">
			Rarity: MAGIC
Ruby
		</Item>
		<Item id="4">
			Rarity: MAGIC
Emerald
		</Item>
		<Item id="5">
			Rarity: NORMAL
Spare Ring
		</Item>
		<ItemSet id="1" useSecondWeaponSet="false">
			<Slot name="Weapon 1" itemId="2" itemPbURL=""/>
			<Slot name="Body Armour" itemId="1" itemPbURL=""/>
			<Slot name="Helmet" itemId="0" itemPbURL=""/>
		</ItemSet>
	</Items>
	<Skills activeSkillSet="1">
		<SkillSet id="1">
			<Skill enabled="true" slot="Weapon 1" source="Item:2:Wooden Club" mainActiveSkill="1">
				<Gem nameSpec="Mace Strike" skillId="Melee1HMacePlayer" level="5" quality="0" enabled="true"/>
			</Skill>
			<Skill enabled="true" mainActiveSkill="1">
				<Gem nameSpec="Earthquake" skillId="EarthquakePlayer" gemId="Metadata/Items/Gem/SkillGemEarthquake" variantId="Earthquake" level="9" quality="12" enabled="true" count="1" statSetIndex="3">
					<StatSetIndex grantedEffect="EarthquakePlayer" index="2"/>
					<StatSetCalcsIndex grantedEffect="EarthquakePlayer" index="1"/>
				</Gem>
				<Gem nameSpec="Brutality I" skillId="SupportBrutalityPlayer" level="1" quality="0" enabled="false" count="1"/>
			</Skill>
			<Skill enabled="false" removed="true">
				<Gem nameSpec="Gone" skillId="GonePlayer" level="1"/>
			</Skill>
		</SkillSet>
	</Skills>
	<Config activeConfigSet="1">
		<ConfigSet id="1" title="Default">
			<Input name="enemyIsBoss" string="None"/>
			<Input name="usePowerCharges" boolean="true"/>
			<Input name="enemyLevel" number="60"/>
			<Input name="multiplierX" number="1.5"/>
			<Placeholder name="enemyArmour" number="8063"/>
			<CustomModifierBlock enabled="true" title="Default">
				+50 to maximum Life
			</CustomModifierBlock>
		</ConfigSet>
	</Config>
	<Notes>lembrar de trocar o anel</Notes>
</PathOfBuilding2>"#;

#[test]
fn small_build_is_read_like_pob_reads_it() {
    let got = import_xml(SMALL).unwrap();
    let b = &got.build;
    assert_eq!((b.class.as_str(), b.ascendancy.as_deref(), b.level), ("Warrior", Some("Titan"), 42));
    // Spec ativo (o segundo), sem o nó do conjunto de armas 2.
    assert_eq!(b.passives, vec![10, 20, 30]);
    assert_eq!(got.inactive_weapon_set_nodes, vec![40]);
    assert_eq!(got.tree_version.as_deref(), Some("1_0"));
    // Escolhas de atributo só dos nós alocados.
    assert_eq!(b.attribute_choices.len(), 2);
    assert_eq!(b.attribute_choices[&10], "Str");
    assert_eq!(b.attribute_choices[&20], "Dex");
    // Itens por slot, joia só no socket alocado, texto sem a indentação do XML nem o <ModRange>.
    let slots: Vec<&str> = b.items.iter().map(|i| i.slot.as_str()).collect();
    assert_eq!(slots, vec!["Weapon 1", "Body Armour", "Jewel 20"]);
    assert_eq!(b.items[1].text, "Rarity: RARE\nDoom & Gloom\nLeather Vest\n+10 to maximum Life");
    assert_eq!(b.items[1].rarity, "RARE");
    // Grupos na ordem do PoB (o removido fica fora), grupo e parte principais.
    assert_eq!(b.skills.len(), 2);
    assert_eq!(got.granted_groups, vec![0]);
    assert_eq!((b.main.group, b.main.part), (2, 2));
    let eq = &b.skills[1].gems[0];
    assert_eq!((eq.name.as_str(), eq.level, eq.quality, eq.enabled), ("Earthquake", 9, 12, true));
    assert!(!b.skills[1].gems[1].enabled);
    assert_eq!(got.gem_refs[1][0].gem_id, "Metadata/Items/Gem/SkillGemEarthquake");
    // Config: texto, verdadeiro/falso, inteiro e fração; Placeholder fora; bloco de mods em customMods.
    assert_eq!(b.config["enemyIsBoss"], "None");
    assert_eq!(b.config["usePowerCharges"], true);
    assert_eq!(b.config["enemyLevel"], 60);
    assert_eq!(b.config["multiplierX"], 1.5);
    assert!(!b.config.contains_key("enemyArmour"));
    assert_eq!(b.config["customMods"], "+50 to maximum Life");
    // O que não cabe na build vira aviso.
    let all = got.warnings.join("\n");
    for expected in ["Spec", "socket não alocado", "fora do conjunto ativo", "conjunto de armas", "removidos", "concedidos",
                     "notas da build", "mods personalizados"] {
        assert!(all.contains(expected), "falta o aviso `{expected}` em:\n{all}");
    }
}

#[test]
fn second_weapon_set_becomes_the_wielded_weapons() {
    let xml = r#"<PathOfBuilding2><Build className="Monk" ascendClassName="None" level="10" mainSocketGroup="1"/>
      <Items activeItemSet="1"><Item id="1">Rarity: NORMAL
Staff A</Item><Item id="2">Rarity: NORMAL
Staff B</Item>
      <ItemSet id="1" useSecondWeaponSet="true"><Slot name="Weapon 1" itemId="1"/><Slot name="Weapon 1 Swap" itemId="2"/></ItemSet></Items></PathOfBuilding2>"#;
    let got = import_xml(xml).unwrap();
    assert_eq!(got.weapon_set, 2);
    assert_eq!(got.build.ascendancy, None);
    let by_slot: Vec<(&str, &str)> = got.build.items.iter().map(|i| (i.slot.as_str(), i.text.lines().last().unwrap())).collect();
    assert_eq!(by_slot, vec![("Weapon 1 Swap", "Staff A"), ("Weapon 1", "Staff B")]);
}

#[test]
fn main_active_skill_moves_the_measured_gem_first() {
    let xml = r#"<PathOfBuilding2><Build className="Druid" level="30" mainSocketGroup="1"/>
      <Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true" mainActiveSkill="2">
        <Gem nameSpec="Spell Totem" skillId="SpellTotemPlayer" level="3"/>
        <Gem nameSpec="Fire Attunement" skillId="SupportFireAttunementPlayer" level="1"/>
        <Gem nameSpec="Arc" skillId="ArcPlayer" level="8"/>
      </Skill></SkillSet></Skills></PathOfBuilding2>"#;
    let got = import_xml(xml).unwrap();
    let names: Vec<&str> = got.build.skills[0].gems.iter().map(|g| g.name.as_str()).collect();
    assert_eq!(names, vec!["Arc", "Spell Totem", "Fire Attunement"]);
    assert_eq!(got.gem_refs[0][0].skill_id, "ArcPlayer");
    assert!(got.warnings.iter().any(|w| w.contains("mainActiveSkill")));
}

#[test]
fn rejects_what_is_not_a_poe2_build() {
    assert!(build_from_xml("<PathOfBuilding><Build/></PathOfBuilding>").unwrap_err().contains("PoE 1"));
    assert!(build_from_xml("<html></html>").is_err());
    assert!(build_from_xml("<PathOfBuilding2><Build").is_err());
    assert!(build_from_code("isto não é base64!").is_err());
}

#[test]
fn xml_reader_handles_entities_comments_and_cdata() {
    let n = xml::parse("<?xml version='1.0'?><!-- c --><a x='1 &lt; 2' y=\"&#65;&#x42;\"><b/>t&amp;u<![CDATA[<raw>]]><c>z</c></a>").unwrap();
    assert_eq!(n.attr("x"), Some("1 < 2"));
    assert_eq!(n.attr("y"), Some("AB"));
    assert_eq!(n.text, "t&u<raw>");
    assert_eq!(n.children.len(), 2);
    assert_eq!(n.child("c").unwrap().text, "z");
    assert!(xml::parse("<a><b></a>").is_err());
}

fn deflate_store(data: &[u8]) -> Vec<u8> {
    // zlib sem compressão (blocos "stored"), só para montar um código de importação no teste.
    let mut out = vec![0x78, 0x01];
    for (i, chunk) in data.chunks(65535).enumerate() {
        let last = (i + 1) * 65535 >= data.len();
        out.push(last as u8);
        out.extend_from_slice(&(chunk.len() as u16).to_le_bytes());
        out.extend_from_slice(&(!(chunk.len() as u16)).to_le_bytes());
        out.extend_from_slice(chunk);
    }
    let (mut a, mut b) = (1u32, 0u32);
    for &byte in data {
        a = (a + byte as u32) % 65521;
        b = (b + a) % 65521;
    }
    out.extend_from_slice(&((b << 16) | a).to_be_bytes());
    out
}

fn base64_url(data: &[u8]) -> String {
    const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut out = String::new();
    for chunk in data.chunks(3) {
        let n = (chunk[0] as u32) << 16 | (*chunk.get(1).unwrap_or(&0) as u32) << 8 | *chunk.get(2).unwrap_or(&0) as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

#[test]
fn import_code_gives_the_same_build_as_the_xml() {
    let code = base64_url(&deflate_store(SMALL.as_bytes()));
    let from_code = build_from_code(&format!("  {code}\n")).unwrap();
    let from_xml = build_from_xml(SMALL).unwrap();
    assert_eq!(serde_json::to_value(&from_code).unwrap(), serde_json::to_value(&from_xml).unwrap());
    assert_eq!(calc_import::import_any(&code).unwrap().build.level, 42);
}

#[test]
fn real_character_squire_xml() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../oracle/builds/squire.xml");
    let text = std::fs::read_to_string(path).unwrap();
    let got = import_xml(&text).unwrap();
    let b = &got.build;
    assert_eq!((b.class.as_str(), b.ascendancy.as_deref(), b.level), ("Duelist", Some("Knight"), 92));
    assert_eq!(b.passives.len(), 125);
    assert_eq!(b.attribute_choices.len(), 45);
    assert!(b.attribute_choices.values().all(|v| v == "Str"));
    assert_eq!(b.items.len(), 14);
    assert!(b.items.iter().any(|i| i.slot == "Weapon 2" && i.text.contains("Aegis Aurora")));
    assert_eq!(b.skills.len(), 9);
    assert_eq!(b.main.group, 2);
    assert_eq!(b.config["questAct 1ClearfellBeira"], false);
}

#[test]
fn gems_resolve_like_pob_with_game_data() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../gamedata/1.0");
    let data = calc_core::GameData::load(&dir).unwrap();
    // "Blind I" virou "Surprise Attack" (acha pelo gemId); "Unleash" é skill e support: fica o id do efeito.
    let xml = r#"<PathOfBuilding2><Build className="Witch" level="30" mainSocketGroup="1"/>
      <Skills activeSkillSet="1"><SkillSet id="1"><Skill enabled="true">
        <Gem nameSpec="Essence Drain" skillId="EssenceDrainPlayer" gemId="Metadata/Items/Gem/SkillGemEssenceDrain" variantId="EssenceDrain" level="8"/>
        <Gem nameSpec="Blind I" skillId="SupportBlindPlayer" gemId="Metadata/Items/Gems/SupportGemBlind" variantId="BlindSupport" level="1"/>
        <Gem nameSpec="Unleash" skillId="SupportUnleashPlayer" level="1"/>
      </Skill></SkillSet></Skills></PathOfBuilding2>"#;
    let mut got = import_xml(xml).unwrap();
    got.resolve_gems(&data);
    let names: Vec<&str> = got.build.skills[0].gems.iter().map(|g| g.name.as_str()).collect();
    assert_eq!(names, vec!["Essence Drain", "Surprise Attack", "SupportUnleashPlayer"]);
    assert!(got.warnings.iter().any(|w| w.contains("Blind I -> Surprise Attack")));
}

fn real(name: &str) -> calc_import::Imported {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../oracle/builds/reais").join(name);
    import_xml(&std::fs::read_to_string(path).unwrap()).unwrap()
}

#[test]
fn endgame_build_brings_jewels_runes_and_attribute_choices() {
    let got = real("titan-earthquake-l92.xml");
    let b = &got.build;
    assert_eq!((b.class.as_str(), b.ascendancy.as_deref(), b.level), ("Warrior", Some("Titan"), 92));
    // As joias dos <Sockets> do Spec chegam com o nó do socket no slot e com o texto.
    let jewels: Vec<_> = b.items.iter().filter(|i| i.slot.starts_with("Jewel ")).collect();
    assert_eq!(jewels.iter().map(|i| i.slot.as_str()).collect::<Vec<_>>(), ["Jewel 11753", "Jewel 15484", "Jewel 58953"]);
    for jewel in &jewels {
        let node: u32 = jewel.slot["Jewel ".len()..].parse().unwrap();
        assert!(b.passives.contains(&node), "o socket {node} está alocado");
        assert!(jewel.text.lines().count() > 4, "joia com texto: {}", jewel.text);
    }
    assert!(b.items.iter().filter(|i| i.text.contains("Rune: Greater Iron Rune")).count() >= 1);
    assert_eq!(b.attribute_choices.len(), 20);
    assert!(b.attribute_choices.values().all(|v| v == "Str"));
    assert!(b.attribute_choices.keys().all(|id| b.passives.contains(id)));
}

#[test]
fn main_group_off_for_the_active_set_uses_the_set_it_belongs_to() {
    // CalcSetup.lua: env.weaponSet = GetSocketGroupWeaponSet(grupo principal). O ItemSet diz conjunto 2, o grupo
    // principal tem set2="false": o PoB (e a importação) usa o conjunto 1 e as armas do 2 ficam como Swap.
    let got = real("amazon-spear-buckler-l91-grupo-no-conjunto1.xml");
    assert_eq!(got.weapon_set, 1);
    assert!(got.warnings.iter().any(|w| w.contains("a build usa o conjunto 1")), "{:?}", got.warnings);
    let slot = |name: &str| got.build.items.iter().find(|i| i.slot == name).map(|i| i.text.clone()).unwrap_or_default();
    assert!(slot("Weapon 1 Swap").contains("Rarity: UNIQUE"), "{}", slot("Weapon 1 Swap"));
    assert!(slot("Weapon 1").contains("Rarity: RARE"), "{}", slot("Weapon 1"));

    // Com o grupo principal ligado para o conjunto 2, vale o conjunto do ItemSet.
    let got = real("amazon-spear-buckler-l91.xml");
    assert_eq!(got.weapon_set, 2);
    assert!(slot_of(&got, "Weapon 1").contains("Rarity: UNIQUE"));
    assert!(got.warnings.iter().any(|w| w.contains("ligados só a outro conjunto de armas")), "{:?}", got.warnings);
}

fn slot_of(got: &calc_import::Imported, name: &str) -> String {
    got.build.items.iter().find(|i| i.slot == name).map(|i| i.text.clone()).unwrap_or_default()
}

#[test]
fn ggg_character_import_keeps_what_the_xml_has() {
    let got = real("knight-cetro-l85.xml");
    let b = &got.build;
    assert_eq!((b.class.as_str(), b.ascendancy.as_deref(), b.level), ("Duelist", Some("Knight"), 85));
    assert_eq!(b.items.len(), 15);
    assert_eq!(got.inactive_weapon_set_nodes.len(), 2);
    // Summon Squire: grupo concedido pela árvore com as gems que o autor pôs nele; sem equipamento do companion.
    let squire = b.skills.iter().find(|g| g.source.as_deref() == Some("Tree:52006")).expect("grupo do Squire");
    assert_eq!(squire.gems[0].name, "Summon Squire");
    assert!(squire.gems.len() > 1);
    assert!(b.companions.is_empty());
    // Variante de nó: a escolha (`effectId`) fica na build e volta na exportação.
    assert_eq!(b.attribute_choices.get(&36189).map(String::as_str), Some("21650"));
    assert!(!got.warnings.iter().any(|w| w.contains("VariantOverride")), "{:?}", got.warnings);
}
