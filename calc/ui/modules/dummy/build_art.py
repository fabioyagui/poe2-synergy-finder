"""Modela e renderiza o boneco de treino do módulo Dummy (arte própria, sem nada do cliente do jogo).

Uso: blender -b -P ui/modules/dummy/build_art.py -- <pasta de saída> [--draft]
     depois, com o Python do sistema (Pillow): python ui/modules/dummy/build_art.py <a mesma pasta>  -> img/*.webp
     com --moves no fim das duas linhas: só os quadros do golpe -> img/move-*.webp (folhas de quadros)
Saídas: whole.png (armadura inteira), broken.png (peito quebrado) e stage.png (o pátio, sem o boneco). Mesma câmera nas três.
"""
import math
import random
import sys
from pathlib import Path

try:
    import bpy
except ImportError:  # segunda passada, fora do Blender: PNG -> WebP
    from PIL import Image
    if "--moves" in sys.argv:
        for kind in ("whole", "broken"):
            for side in ("left", "right"):
                frames = [Image.open(f) for f in sorted(Path(sys.argv[1]).glob(f"move-{kind}-{side}-*.png"))]
                w, h = frames[0].size
                sheet = Image.new("RGBA", (w * 4, h * -(-len(frames) // 4)))
                for i, frame in enumerate(frames):
                    sheet.paste(frame, (i % 4 * w, i // 4 * h))
                target = Path(__file__).resolve().parent / "img" / f"move-{kind}-{side}.webp"
                sheet.save(target, quality=82, method=6)
                print(target.name, len(frames), (w, h), target.stat().st_size)
        sys.exit()
    for name in ("whole", "broken", "stage"):
        image = Image.open(Path(sys.argv[1]) / f"{name}.png")
        target = Path(__file__).resolve().parent / "img" / f"{name}.webp"
        target.parent.mkdir(exist_ok=True)
        image.save(target, quality=86, method=6)
        print(target.name, image.size, target.stat().st_size)
    sys.exit()
from mathutils import Vector, noise

args = sys.argv[sys.argv.index("--") + 1:]
OUT = Path(args[0])
DRAFT = "--draft" in args
MOVES = "--moves" in args
random.seed(11)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


# ---------- materiais ----------

def material(name, dark, light, rough=0.8, metal=0.0, scale=6.0, stretch=(1, 1, 1), bump=0.4, detail=9.0, rust=None, fine=60.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    bsdf = n["Principled BSDF"]
    co = n.new("ShaderNodeTexCoord")
    mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = stretch
    l.new(co.outputs["Object"], mp.inputs["Vector"])

    def tex(s, d, r=0.62):
        t = n.new("ShaderNodeTexNoise")
        t.inputs["Scale"].default_value, t.inputs["Detail"].default_value, t.inputs["Roughness"].default_value = s, d, r
        l.new(mp.outputs["Vector"], t.inputs["Vector"])
        return t

    big, small = tex(scale, detail), tex(fine, 4)
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.32, 0.72
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (*dark, 1), (*light, 1)
    l.new(big.outputs["Fac"], ramp.inputs["Fac"])
    colour = ramp.outputs["Color"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if rust:
        spots = tex(scale * 0.7, 12, 0.72)
        mask = n.new("ShaderNodeValToRGB")
        mask.color_ramp.elements[0].position, mask.color_ramp.elements[1].position = 0.50, 0.60
        l.new(spots.outputs["Fac"], mask.inputs["Fac"])
        mix = n.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        l.new(mask.outputs["Color"], mix.inputs[0])
        l.new(colour, mix.inputs[6])
        mix.inputs[7].default_value = (*rust, 1)
        colour = mix.outputs[2]
        inv = n.new("ShaderNodeMapRange")
        inv.inputs["To Min"].default_value, inv.inputs["To Max"].default_value = metal, 0.05
        l.new(mask.outputs["Color"], inv.inputs["Value"])
        l.new(inv.outputs["Result"], bsdf.inputs["Metallic"])
        rg = n.new("ShaderNodeMapRange")
        rg.inputs["To Min"].default_value, rg.inputs["To Max"].default_value = rough, 0.95
        l.new(mask.outputs["Color"], rg.inputs["Value"])
        l.new(rg.outputs["Result"], bsdf.inputs["Roughness"])
    # Sujeira nos cantos e desgaste nas quinas: é o que dá a cara de peça usada.
    ao = n.new("ShaderNodeAmbientOcclusion")
    ao.inputs["Distance"].default_value = 0.18
    dirt = n.new("ShaderNodeMix")
    dirt.data_type, dirt.blend_type = "RGBA", "MULTIPLY"
    dirt.inputs[0].default_value = 0.85
    l.new(colour, dirt.inputs[6])
    l.new(ao.outputs["Color"], dirt.inputs[7])
    l.new(dirt.outputs[2], bsdf.inputs["Base Color"])
    add = n.new("ShaderNodeMath")
    add.operation = "MULTIPLY_ADD"
    add.inputs[1].default_value = 0.35
    l.new(small.outputs["Fac"], add.inputs[0])
    l.new(big.outputs["Fac"], add.inputs[2])
    b = n.new("ShaderNodeBump")
    b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = bump, 0.03
    l.new(add.outputs["Value"], b.inputs["Height"])
    l.new(b.outputs["Normal"], bsdf.inputs["Normal"])
    return m


WOOD = material("wood", (0.018, 0.010, 0.006), (0.13, 0.072, 0.036), 0.82, scale=5, stretch=(7, 7, 0.8), bump=0.9, fine=22)
WOODX = material("woodx", (0.018, 0.010, 0.006), (0.12, 0.066, 0.034), 0.82, scale=5, stretch=(0.8, 7, 7), bump=0.9, fine=22)
SACK = material("sack", (0.075, 0.045, 0.022), (0.30, 0.20, 0.105), 0.95, scale=3.2, bump=0.55, fine=120)
IRON = material("iron", (0.045, 0.045, 0.048), (0.24, 0.235, 0.225), 0.42, 0.95, scale=3.5, bump=0.35, rust=(0.085, 0.030, 0.012), fine=45)
TRIM = material("trim", (0.10, 0.052, 0.014), (0.42, 0.25, 0.085), 0.38, 1.0, scale=9, bump=0.3, rust=(0.035, 0.030, 0.018), fine=70)
LEATHER = material("leather", (0.014, 0.008, 0.005), (0.075, 0.036, 0.018), 0.62, scale=8, bump=0.5, fine=90)
CLOTH = material("cloth", (0.035, 0.005, 0.004), (0.17, 0.022, 0.014), 0.95, scale=4, bump=0.5, fine=150)
STRAW = material("straw", (0.13, 0.075, 0.022), (0.50, 0.34, 0.13), 0.85, scale=12, bump=0.1)
ROPE = material("rope", (0.09, 0.055, 0.025), (0.33, 0.22, 0.11), 0.95, scale=30, bump=0.6)
STONE = material("stone", (0.020, 0.019, 0.018), (0.115, 0.105, 0.092), 0.9, scale=2.2, bump=1.0, fine=26)
WAX = material("wax", (0.30, 0.22, 0.12), (0.55, 0.44, 0.27), 0.5, scale=8, bump=0.1)
DARK = material("dark", (0.002, 0.002, 0.002), (0.004, 0.003, 0.003), 1.0)


def weave(m, scale=150, power=0.45):
    """Trama do pano: duas ondas cruzadas somadas ao relevo."""
    n, l = m.node_tree.nodes, m.node_tree.links
    co, old = n.new("ShaderNodeTexCoord"), n["Bump"]
    total = None
    for axis in ("X", "Z"):
        w = n.new("ShaderNodeTexWave")
        w.bands_direction = axis
        w.inputs["Scale"].default_value, w.inputs["Distortion"].default_value, w.inputs["Detail"].default_value = scale / 6, 1.6, 2
        w.inputs["Detail Scale"].default_value = 3
        l.new(co.outputs["Object"], w.inputs["Vector"])
        if total:
            a = n.new("ShaderNodeMath")
            a.operation = "MULTIPLY"
            l.new(total.outputs["Fac"], a.inputs[0])
            l.new(w.outputs["Fac"], a.inputs[1])
            total = a
        else:
            total = w
    b = n.new("ShaderNodeBump")
    b.inputs["Strength"].default_value, b.inputs["Distance"].default_value = power, 0.012
    l.new(total.outputs["Value"], b.inputs["Height"])
    l.new(old.outputs["Normal"], b.inputs["Normal"])
    l.new(b.outputs["Normal"], n["Principled BSDF"].inputs["Normal"])


weave(SACK)


def glow(name, colour, power):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Emission Color"].default_value = (*colour, 1)
    b.inputs["Emission Strength"].default_value = power
    b.inputs["Base Color"].default_value = (0, 0, 0, 1)
    return m


FLAME = glow("flame", (1.0, 0.30, 0.05), 2.6)

# ---------- peças ----------

GROUPS = {"always": [], "whole": [], "broken": [], "stage": []}
GROUP = "always"
PARTS = {"base": [], "body": [], "head": [], "rag": [], "shield": [], "chain": []}  # o que balança junto no golpe
PART = "body"


def keep(o, mat):
    o.data.materials.clear()
    o.data.materials.append(mat)
    GROUPS[GROUP].append(o)
    PARTS["base" if GROUP == "stage" or o.name.startswith("debris") else PART].append(o)
    return o


def mesh(name, verts, faces, mat, smooth=True):
    d = bpy.data.meshes.new(name)
    d.from_pydata([tuple(v) for v in verts], [], faces)
    d.validate()
    o = bpy.data.objects.new(name, d)
    scene.collection.objects.link(o)
    if smooth:
        d.polygons.foreach_set("use_smooth", [True] * len(d.polygons))
    return keep(o, mat)


def mods(o, bevel=0.0, thick=0.0, sub=0):
    if thick:
        s = o.modifiers.new("solid", "SOLIDIFY")
        s.thickness, s.offset = thick, 1
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width, b.segments, b.limit_method = bevel, 3, "ANGLE"
    if sub:
        s = o.modifiers.new("sub", "SUBSURF")
        s.levels = s.render_levels = sub
    return o


def box(size, at, rot, mat, rough=0.012, bevel=0.018, cuts=9):
    """Viga de madeira ou pedra: caixa subdividida com as faces tortas."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.subdivide(number_cuts=cuts)
    bpy.ops.object.mode_set(mode="OBJECT")
    off = Vector((random.random() * 50, random.random() * 50, random.random() * 50))
    for v in o.data.vertices:
        v.co += noise.noise_vector(v.co * 3 + off) * rough
    o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
    return mods(keep(o, mat), bevel=bevel)


def tube(points, radius, mat, radii=None, cyclic=False, sides=5):
    c = bpy.data.curves.new("tube", "CURVE")
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.use_fill_caps = "3D", radius, sides, True
    s = c.splines.new("NURBS")
    s.points.add(len(points) - 1)
    for i, p in enumerate(points):
        s.points[i].co = (*p, 1)
        s.points[i].radius = radii[i] if radii else 1
    s.use_endpoint_u, s.use_cyclic_u, s.order_u = not cyclic, cyclic, 3
    o = bpy.data.objects.new("tube", c)
    scene.collection.objects.link(o)
    return keep(o, mat)


def lathe(profile, mat, a0=0.0, a1=math.tau, steps=64, flat=1.0, at=(0, 0, 0), wobble=0.0, name="lathe"):
    """Sólido de revolução em volta de z: profile = [(raio, z)], `flat` achata em y."""
    closed = abs(a1 - a0 - math.tau) < 1e-6
    n = steps if closed else steps + 1
    verts, faces = [], []
    for r, z in profile:
        for i in range(n):
            a = a0 + (a1 - a0) * i / steps
            p = Vector((math.cos(a) * r, math.sin(a) * r * flat, z))
            if wobble:
                p += noise.noise_vector(p * 2.3 + Vector((7, 3, 1))) * wobble
            verts.append(p + Vector(at))
    for j in range(len(profile) - 1):
        for i in range(steps):
            k = (i + 1) % n
            faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    return mesh(name, verts, faces, mat)


def straw(at, direction, count, length=0.3, spread=0.5):
    d = Vector(direction).normalized()
    for _ in range(count):
        v = (d + Vector([random.uniform(-spread, spread) for _ in range(3)])).normalized()
        p = Vector(at) + Vector([random.uniform(-0.035, 0.035) for _ in range(3)])
        k = length * random.uniform(0.5, 1.15)
        tube([p, p + v * k * 0.5, p + v * k + Vector((0, 0, -0.10 * k * random.random() * 4))], random.uniform(0.0028, 0.0055), STRAW, sides=1)


def rivet(at, r=0.016, mat=None):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=at, segments=14, ring_count=8)
    o = bpy.context.object
    o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
    keep(o, mat or TRIM)


def chain(a, b, sag, links, size=0.042):
    a, b = Vector(a), Vector(b)
    pts = [a.lerp(b, i / links) - Vector((0, 0, math.sin(math.pi * i / links) * sag)) for i in range(links + 1)]
    for i in range(links):
        bpy.ops.mesh.primitive_torus_add(major_radius=size, minor_radius=size * 0.27, major_segments=18, minor_segments=8, location=(pts[i] + pts[i + 1]) / 2)
        o = bpy.context.object
        o.scale = (1.45, 0.85, 1)
        o.rotation_mode = "QUATERNION"
        q = (pts[i + 1] - pts[i]).to_track_quat("X", "Z")
        from mathutils import Quaternion
        o.rotation_quaternion = q @ Quaternion((1, 0, 0), math.pi / 2 * (i % 2) + 0.4)
        o.data.polygons.foreach_set("use_smooth", [True] * len(o.data.polygons))
        keep(o, IRON)


# Frente = -y. Altura total perto de 3.1.
# Estrutura
box((0.20, 0.20, 2.55), (0, 0.10, 1.32), (0, 0, 0.12), WOOD)
box((2.35, 0.15, 0.15), (0, 0.06, 2.06), (0, -0.045, 0), WOODX)
PART = "base"
for s in (-1, 1):
    box((0.13, 0.13, 1.05), (0.33 * s, 0.10, 0.44), (0, -0.72 * s, 0), WOOD)
box((1.25, 0.20, 0.16), (0, 0.10, 0.09), (0, 0, 0.03), WOODX)
box((0.20, 1.10, 0.16), (0, 0.08, 0.10), (0, 0, 0.05), WOOD)
PART = "body"
for z in (0.62, 0.68, 0.74):
    lathe([(0.155, z), (0.175, z + 0.03), (0.155, z + 0.06)], ROPE, at=(0, 0.10, 0), steps=24)

# Corpo de aniagem com costura
body = lathe([(0.02, 0.86), (0.20, 0.88), (0.33, 0.98), (0.385, 1.15), (0.36, 1.34), (0.375, 1.52), (0.45, 1.75), (0.475, 1.94), (0.40, 2.12), (0.22, 2.24), (0.12, 2.30), (0.02, 2.31)],
             SACK, flat=0.72, wobble=0.07, steps=72)
mods(body, sub=2)
for i in range(9):
    z = 0.98 + i * 0.045
    tube([(0.10 + 0.01 * (i % 2), -0.262 - 0.004 * i, z), (0.135, -0.285 - 0.004 * i, z + 0.012), (0.17, -0.262 - 0.003 * i, z)], 0.007, ROPE)
# Braços
for s in (-1, 1):
    arm = [(0.36 * s, 0.03, 2.06), (0.58 * s, 0.03, 2.05 + 0.03 * s), (0.80 * s, 0.03, 2.05 + 0.04 * s), (0.98 * s, 0.03, 2.06 + 0.045 * s)]
    tube(arm, 0.135, SACK, radii=[1.05, 1.12, 1.0, 0.72], sides=10)
    ring = [(0.955 * s, 0.03 + math.cos(a) * 0.112, 2.06 + 0.045 * s + math.sin(a) * 0.112) for a in [i * math.tau / 14 for i in range(14)]]
    tube(ring, 0.017, ROPE, cyclic=True)
    ring = [(0.925 * s, 0.03 + math.cos(a) * 0.116, 2.06 + 0.045 * s + math.sin(a) * 0.116) for a in [i * math.tau / 14 for i in range(14)]]
    tube(ring, 0.017, ROPE, cyclic=True)
    straw((1.0 * s, 0.03, 2.06 + 0.045 * s), (s, -0.25, -0.10), 85, 0.30, 0.42)
straw((0, 0.02, 0.92), (0, -0.2, -1), 90, 0.30, 0.62)
straw((0.30, -0.14, 1.12), (0.7, -0.8, -0.2), 26, 0.17, 0.45)
straw((0, 0.0, 2.30), (0, -0.5, 0.25), 40, 0.17, 0.9)

# Cabeça
PART = "head"
head = lathe([(0.02, 2.30), (0.13, 2.31), (0.20, 2.40), (0.225, 2.54), (0.215, 2.68), (0.15, 2.80), (0.02, 2.84)], SACK, flat=0.92, wobble=0.03, at=(0.0, -0.02, 0))
mods(head, sub=2)


def helm(z0=2.50):
    prof = [(0.262, z0), (0.268, z0 + 0.09), (0.258, z0 + 0.18), (0.225, z0 + 0.28), (0.165, z0 + 0.36), (0.08, z0 + 0.415), (0.005, z0 + 0.435)]
    o = lathe(prof, IRON, at=(0, -0.02, 0), steps=72, wobble=0.012)
    mods(o, thick=0.018, sub=1)
    band = lathe([(0.278, z0 - 0.012), (0.292, z0 + 0.004), (0.292, z0 + 0.062), (0.278, z0 + 0.078)], TRIM, at=(0, -0.02, 0), steps=72)
    mods(band, thick=0.01)
    for i in range(12):
        a = i * math.tau / 12 + 0.26
        rivet((math.cos(a) * 0.293, -0.02 + math.sin(a) * 0.293, z0 + 0.033), 0.013, IRON)
    # Crista e protetor de nariz
    mods(mesh("crest", [(-0.02, -0.300, z0 + 0.05), (0.02, -0.300, z0 + 0.05), (-0.018, -0.235, z0 + 0.30), (0.018, -0.235, z0 + 0.30), (-0.014, -0.08, z0 + 0.465), (0.014, -0.08, z0 + 0.465),
                        (-0.014, 0.10, z0 + 0.435), (0.014, 0.10, z0 + 0.435)], [(0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6)], TRIM), thick=0.022, bevel=0.005)
    mods(mesh("nose", [(-0.040, -0.318, z0 + 0.05), (0.040, -0.318, z0 + 0.05), (-0.030, -0.322, z0 - 0.08), (0.030, -0.322, z0 - 0.08), (0.0, -0.325, z0 - 0.20), (0, -0.345, z0 - 0.06), (0, -0.345, z0 + 0.05)],
              [(0, 6, 5, 2), (6, 1, 3, 5), (2, 5, 4), (5, 3, 4)], IRON), thick=0.014, bevel=0.004)
    # Faces laterais
    for s in (-1, 1):
        a0, a1 = (math.radians(-58), math.radians(28)) if s > 0 else (math.radians(152), math.radians(238))
        plate = lathe([(0.262, z0 + 0.01), (0.258, z0 - 0.09), (0.240, z0 - 0.17), (0.205, z0 - 0.235)], IRON, a0=a0, a1=a1, steps=20, at=(0, -0.02, 0))
        mods(plate, thick=0.015, bevel=0.004)
    # Chifres
    for s in (-1, 1):
        pts = [(0.25 * s, -0.02, z0 + 0.12), (0.40 * s, -0.03, z0 + 0.13), (0.52 * s, -0.06, z0 + 0.22), (0.565 * s, -0.10, z0 + 0.37), (0.53 * s, -0.13, z0 + 0.50)]
        if s > 0:  # o direito está quebrado
            pts = pts[:3]
        tube(pts, 0.062, BONE, radii=[1.0, 0.95, 0.78, 0.5, 0.08][:len(pts)], sides=8)
        lathe([(0.078, -0.02), (0.088, 0.0), (0.078, 0.03)], TRIM, steps=24).matrix_world = __import__("mathutils").Matrix.Translation((0.275 * s, -0.02, z0 + 0.12)) @ __import__("mathutils").Matrix.Rotation(math.pi / 2, 4, "Y")


BONE = material("bone", (0.10, 0.075, 0.045), (0.46, 0.38, 0.26), 0.55, scale=7, bump=0.4, fine=35)
helm()
# Olhos: rasgos costurados no pano
for s in (-1, 1):
    tube([(0.055 * s, -0.232, 2.452), (0.10 * s, -0.222, 2.462), (0.145 * s, -0.196, 2.446)], 0.019, DARK, radii=[0.4, 1, 0.4])
tube([(-0.07, -0.205, 2.365), (0, -0.218, 2.35), (0.08, -0.202, 2.368)], 0.007, DARK)
for i in range(5):
    x = -0.06 + i * 0.032
    tube([(x, -0.212, 2.385), (x + 0.006, -0.222, 2.336)], 0.005, ROPE)
# Corda no pescoço e trapo vermelho
PART = "body"
for z in (2.265, 2.295):
    tube([(math.cos(a) * 0.185, -0.01 + math.sin(a) * 0.165, z + 0.012 * math.sin(a * 2)) for a in [i * math.tau / 18 for i in range(18)]], 0.02, ROPE, cyclic=True)


def rag(x0, x1, z0, z1, y, folds, mat, seed):
    rnd = random.Random(seed)
    nx, nz = 46, 30
    verts, faces = [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, v = i / nx, j / nz
            tear = (0.55 + 0.45 * noise.noise(Vector((u * 7, seed, 0))) + 0.14 * noise.noise(Vector((u * 31, seed, 4))))
            z = z0 + (z1 - z0) * v * tear
            verts.append((x0 + (x1 - x0) * u + 0.025 * noise.noise(Vector((u * 3, v * 3, seed))), y - 0.035 * math.sin(u * math.pi * folds + v) * (0.35 + v) - 0.10 * math.sin(u * math.pi), z))
    for j in range(nz):
        for i in range(nx):
            if rnd.random() < 0.012 and j > 12:
                continue
            k = j * (nx + 1) + i
            faces.append((k, k + 1, k + nx + 2, k + nx + 1))
    return mods(mesh("rag", verts, faces, mat), thick=0.006)


PART = "rag"
rag(-0.30, 0.27, 1.13, 0.30, -0.235, 6, CLOTH, 3)
PART = "body"
# Cinto
belt = lathe([(0.392, 1.10), (0.404, 1.12), (0.402, 1.20), (0.388, 1.22)], LEATHER, flat=0.76, steps=72)
mods(belt, thick=0.02)
mods(lathe([(0.055, -0.012), (0.09, -0.012), (0.09, 0.012), (0.055, 0.012), (0.055, -0.012)], TRIM, steps=6), bevel=0.004).matrix_world = \
    __import__("mathutils").Matrix.Translation((0, -0.335, 1.16)) @ __import__("mathutils").Matrix.Rotation(math.pi / 2, 4, "X")
for x in (-0.30, 0.31):
    box((0.13, 0.09, 0.15), (x, -0.235, 1.08), (0.1, 0, 0.5 * (1 if x > 0 else -1)), LEATHER, 0.008, 0.02, 4)

# Peitoral: superfície com quilha no meio
SHAPE = [(0.352, 1.24), (0.372, 1.32), (0.398, 1.44), (0.435, 1.58), (0.478, 1.74), (0.498, 1.88), (0.468, 2.00), (0.395, 2.10)]


def fine(shape, rows=56):
    out = []
    for i in range(rows + 1):
        z = shape[0][1] + (shape[-1][1] - shape[0][1]) * i / rows
        k = next(j for j in range(len(shape) - 1) if z <= shape[j + 1][1] + 1e-9)
        (r0, z0), (r1, z1) = shape[k], shape[k + 1]
        u = (z - z0) / (z1 - z0)
        out.append((r0 + (r1 - r0) * u, z))
    return out


PLATE = fine(SHAPE)


def breast(cut=None, shift=None, name="breast"):
    a0, a1, n = math.radians(188), math.radians(352), 150
    verts, faces, keepv = [], [], []
    for r, z in PLATE:
        for i in range(n + 1):
            a = a0 + (a1 - a0) * i / n
            keel = math.exp(-((a - math.radians(270)) / 0.13) ** 2) * 0.034
            dent = -0.045 * math.exp(-(((a - math.radians(245)) / 0.17) ** 2 + ((z - 1.62) / 0.09) ** 2))
            rr = r + 0.02 + keel + dent
            verts.append(Vector((math.cos(a) * rr, math.sin(a) * rr * 0.80, z)))
            keepv.append(cut(a, z) if cut else True)
    m = n + 1
    for j in range(len(PLATE) - 1):
        for i in range(n):
            q = (j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i)
            if all(keepv[k] for k in q):
                faces.append(q)
    if shift:
        verts = [shift @ v for v in verts]
    o = mesh(name, verts, faces, IRON)
    return mods(o, thick=0.022, bevel=0.003)


def trimline(a_from, a_to, r, z, rad=0.016):
    pts = []
    for i in range(25):
        a = math.radians(a_from + (a_to - a_from) * i / 24)
        keel = math.exp(-((a - math.radians(270)) / 0.13) ** 2) * 0.034
        rr = r + 0.045 + keel
        pts.append((math.cos(a) * rr, math.sin(a) * rr * 0.80, z))
    return tube(pts, rad, TRIM)


def straps():
    for s in (-1, 1):
        tube([(0.30 * s, -0.30, 2.06), (0.31 * s, -0.18, 2.17), (0.30 * s, 0.05, 2.20)], 0.032, LEATHER)
        rivet((0.30 * s, -0.335, 2.05), 0.026)


GROUP = "whole"
breast()
trimline(190, 350, 0.352, 1.25)
trimline(204, 336, 0.395, 2.095)
straps()
for s in (-1, 1):
    for r, z in SHAPE[1:-1]:
        a = math.radians(270 + 70 * s)
        rivet((math.cos(a) * (r + 0.045), math.sin(a) * (r + 0.045) * 0.8, z), 0.015)
# Relevo no peito: olho dentro de um losango
for k, rad in ((1.0, 0.012), (0.62, 0.009)):
    pts = [(0, 0.17), (0.115, 0), (0, -0.17), (-0.115, 0)]
    for i in range(4):
        (x0, z0), (x1, z1) = pts[i], pts[(i + 1) % 4]
        line = []
        for q in range(7):
            x, z = (x0 + (x1 - x0) * q / 6) * k, (z0 + (z1 - z0) * q / 6) * k
            a = math.radians(270) + x / 0.47
            r = 0.540 + 0.034 * math.exp(-((a - math.radians(270)) / 0.13) ** 2) + (z * 0.13)
            line.append((math.cos(a) * r, math.sin(a) * r * 0.80 - 0.012, 1.80 + z))
        tube(line, rad, TRIM)
rivet((0, -0.445, 1.80), 0.036)

GROUP = "broken"
from mathutils import Euler, Matrix  # noqa: E402


def crack(a):
    return 1.52 + 0.55 * (a - math.radians(262)) + 0.10 * math.sin(a * 17) + 0.05 * math.sin(a * 41 + 1) + 0.025 * math.sin(a * 97)


breast(cut=lambda a, z: z > crack(a) + 0.05 and a > math.radians(243) + 0.10 * math.sin(z * 21) + 0.04 * math.sin(z * 63), name="shard")
low = Matrix.Translation((-0.05, -0.05, -0.13)) @ Matrix.Translation((-0.2, -0.3, 1.45)) @ Euler((0.20, 0.20, -0.05)).to_matrix().to_4x4() @ Matrix.Translation((0.2, 0.3, -1.45))
breast(cut=lambda a, z: z < crack(a) - 0.04 and a < math.radians(318) + 0.08 * math.sin(z * 23) + 0.04 * math.sin(z * 61), shift=low, name="hang")
tube([(0.30, -0.30, 2.06), (0.31, -0.18, 2.17), (0.30, 0.05, 2.20)], 0.032, LEATHER)
rivet((0.30, -0.335, 2.05), 0.026)
tube([(-0.30, -0.26, 2.12), (-0.38, -0.33, 1.98), (-0.40, -0.36, 1.80), (-0.36, -0.37, 1.66)], 0.022, LEATHER)
# Rasgos no pano com palha saindo
for at, d in (((-0.20, -0.31, 1.80), (-0.4, -1, 0.05)), ((-0.05, -0.335, 1.70), (0, -1, -0.3)), ((0.17, -0.30, 1.42), (0.5, -1, -0.3))):
    p = Vector(at)
    tube([p + Vector((-0.08, 0.02, 0.10)), p, p + Vector((0.07, 0.02, -0.11))], 0.034, DARK, radii=[0.2, 1, 0.2])
    straw(at, d, 46, 0.20, 0.55)
for at, rot in (((-0.62, -0.62, 0.05), (1.3, 0.2, 0.5)), ((0.52, -0.72, 0.04), (1.5, 0.1, -0.8)), ((0.13, -0.86, 0.03), (1.45, 0, 2.1))):
    t = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Scale(0.42, 4) @ Matrix.Translation((0, 0.42, -1.75))
    lo = 235 + random.random() * 20
    breast(cut=lambda a, z, lo=lo: math.radians(lo) + 0.07 * math.sin(z * 33) < a < math.radians(lo + 52) and 1.52 + 0.05 * math.sin(a * 30) < z < 1.95, shift=t, name="debris")

GROUP = "always"
# Ombreiras em lâminas
for s in (-1, 1):
    for k in range(4):
        r = 0.265 - 0.022 * k
        o = lathe([(r * math.cos(b), r * math.sin(b)) for b in [math.radians(6 + i * 14) for i in range(6)]] + [(0.03, r * 0.99)], IRON if k % 2 == 0 or k == 3 else IRON, steps=40, flat=0.95)
        mods(o, thick=0.014, bevel=0.004)
        rim = tube([(math.cos(a) * (r + 0.012), math.sin(a) * (r + 0.012) * 0.95, 0.025) for a in [i * math.tau / 28 for i in range(28)]], 0.013, TRIM, cyclic=True)
        m = Matrix.Translation(((0.44 + 0.085 * k) * s, 0.0, 2.085 - 0.052 * k)) @ Matrix.Rotation(math.radians(24 + 13 * k) * s, 4, "Y")
        o.matrix_world = m
        rim.matrix_world = m
    if s < 0:
        for k in range(3):
            base = Vector(((0.50 + 0.09 * k) * s, -0.03, 2.31 - 0.055 * k))
            tube([base, base + Vector((0.05 * s, -0.01, 0.11)), base + Vector((0.075 * s, -0.02, 0.23 - 0.03 * k))], 0.032, IRON, radii=[1, 0.65, 0.05])


def shield():
    """Escudo redondo de madeira pendurado no braço esquerdo de quem olha."""
    items = []
    before = len(GROUPS[GROUP])
    lathe([(0.0, 0.075), (0.16, 0.065), (0.30, 0.03), (0.37, 0.0)], WOOD, steps=64)
    mods(GROUPS[GROUP][-1], thick=0.03)
    lathe([(0.355, 0.0), (0.395, 0.0), (0.395, 0.045), (0.355, 0.05), (0.355, 0.0)], IRON, steps=64)
    lathe([(0.115, 0.075), (0.10, 0.115), (0.06, 0.15), (0.0, 0.165)], IRON, steps=40)
    lathe([(0.10, 0.075), (0.135, 0.075), (0.135, 0.098), (0.10, 0.10)], TRIM, steps=40)
    for i in range(12):
        a = i * math.tau / 12
        rivet((math.cos(a) * 0.375, math.sin(a) * 0.375, 0.052), 0.014)
    for i in range(4):
        a = i * math.tau / 4 + 0.785
        tube([(math.cos(a) * 0.13, math.sin(a) * 0.13, 0.095), (math.cos(a) * 0.25, math.sin(a) * 0.25, 0.075), (math.cos(a) * 0.37, math.sin(a) * 0.37, 0.045)], 0.018, IRON)
    m = Matrix.Translation((-0.93, -0.20, 1.83)) @ Euler((math.radians(82), math.radians(5), math.radians(-14))).to_matrix().to_4x4()
    for o in GROUPS[GROUP][before:]:
        o.matrix_world = m @ (Matrix.Translation(o.location) if o.name.startswith("Sphere") else Matrix.Identity(4))
    return items


PART = "shield"
shield()
PART = "body"


def sword(at, rot, length=0.95):
    before = len(GROUPS[GROUP])
    w = 0.042
    mods(mesh("blade", [(-w, 0, 0), (0, -0.012, 0), (w, 0, 0), (0, 0.012, 0), (-w * 0.8, 0, length), (0, -0.010, length), (w * 0.8, 0, length), (0, 0.010, length), (0, 0, length + 0.1)],
              [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 8), (5, 6, 8), (6, 7, 8), (7, 4, 8)], IRON, smooth=False), bevel=0.002)
    tube([(-0.15, 0, -0.03), (0, 0, 0.0), (0.15, 0, -0.03)], 0.022, TRIM, radii=[1.2, 0.9, 1.2])
    tube([(0, 0, 0), (0, 0, -0.10), (0, 0, -0.22)], 0.019, LEATHER)
    rivet((0, 0, -0.25), 0.036)
    m = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4()
    for o in GROUPS[GROUP][before:]:
        o.matrix_world = m @ (Matrix.Translation(o.location) if o.name.startswith("Sphere") else Matrix.Identity(4))


def arrow(at, d, length=0.52):
    p, d = Vector(at), Vector(d).normalized()
    tube([p, p + d * length], 0.0085, WOOD)
    q = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    for i in range(3):
        o = mesh("fletch", [(0.007, 0, 0), (0.046, 0, 0.035), (0.046, 0, 0.13), (0.007, 0, 0.115)], [(0, 1, 2, 3)], CLOTH)
        o.matrix_world = Matrix.Translation(p + d * (length - 0.13)) @ q @ Matrix.Rotation(i * math.tau / 3, 4, "Z")


arrow((0.20, -0.29, 1.36), (0.55, -1, 0.30))
arrow((0.27, -0.24, 1.29), (0.95, -0.9, 0.12), 0.46)
arrow((0.66, -0.10, 2.05), (0.35, -1, 0.75), 0.48)
PART = "head"
arrow((-0.12, -0.20, 2.74), (-0.75, -0.9, 0.9), 0.42)
PART = "body"
# Correntes presas às pontas da trave
chain((1.02, 0.02, 1.98), (0.36, -0.22, 1.24), 0.16, 15)
PART = "chain"
chain((0.92, -0.05, 1.95), (0.98, -0.12, 1.15), 0.0, 12, 0.036)
rivet((0.98, -0.12, 1.08), 0.06, IRON)

# ---------- pátio ----------
GROUP = "stage"
for ring, (r0, r1, n) in enumerate(((0.0, 0.62, 1), (0.64, 1.16, 9), (1.18, 1.75, 14), (1.77, 2.45, 19), (2.47, 3.25, 24), (3.27, 4.2, 29), (4.22, 5.3, 34))):
    for i in range(n):
        a0, a1 = i * math.tau / n + ring * 0.17, (i + 1) * math.tau / n + ring * 0.17
        gap = 0.02 / max(0.3, (r0 + r1) / 2)
        st = 40 if n == 1 else 7
        z = random.uniform(-0.035, 0.018) if ring else 0.02
        verts, faces = [], []
        for zz in (z, z - 0.2):
            for q in range(st + 1):
                a = a0 + gap + (a1 - a0 - 2 * gap) * q / st
                for r in ([r1] if n == 1 else [r0, r1]):
                    e = noise.noise(Vector((math.cos(a) * r * 3, math.sin(a) * r * 3, ring))) * 0.022
                    verts.append((math.cos(a) * (r + e), math.sin(a) * (r + e), zz + e * 0.5))
        if n == 1:
            m = st + 1
            faces = [tuple(range(m))] + [(q, q + 1, m + q + 1, m + q) for q in range(st)]
        else:
            m = 2 * (st + 1)
            for q in range(st):
                b = q * 2
                faces += [(b, b + 1, b + 3, b + 2), (b + 1, m + b + 1, m + b + 3, b + 3), (b, b + 2, m + b + 2, m + b)]
            faces += [(0, m, m + 1, 1), (m - 2, m - 1, 2 * m - 1, 2 * m - 2)]
        mods(mesh("slab", verts, faces, STONE, smooth=False), bevel=0.014)
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.10))
keep(bpy.context.object, DARK)
# Muro ao fundo com colunas
for row in range(9):
    x = -6.2 + (row % 2) * 0.42
    while x < 6.2:
        w = random.uniform(0.62, 1.05)
        box((w - 0.03, 0.55, 0.50), (x + w / 2, 4.1 + random.uniform(-0.04, 0.04), 0.22 + row * 0.53), (0, 0, 0), STONE, 0.035, 0.03, 4)
        x += w
for x in (-3.35, 3.35):
    lathe([(0.52, -0.1), (0.52, 0.22), (0.42, 0.32), (0.36, 0.42), (0.34, 2.4), (0.33, 4.6)], STONE, steps=10, at=(x, 3.3, 0), wobble=0.05)
# Tocheiros de ferro
TORCH = [(-2.15, 1.35), (2.2, 1.55)]
for x, y in TORCH:
    lathe([(0.20, 0.0), (0.05, 0.08), (0.032, 0.2), (0.032, 1.55), (0.05, 1.6), (0.17, 1.68), (0.22, 1.86)], IRON, steps=20, at=(x, y, 0))
    for i in range(6):
        a = i * math.tau / 6
        tube([(x + math.cos(a) * 0.20, y + math.sin(a) * 0.20, 1.80), (x + math.cos(a) * 0.25, y + math.sin(a) * 0.25, 1.95), (x + math.cos(a) * 0.20, y + math.sin(a) * 0.20, 2.06)], 0.014, IRON)
    for i in range(9):
        h = random.uniform(0.22, 0.52)
        ox, oy = random.uniform(-0.10, 0.10), random.uniform(-0.10, 0.10)
        tube([(x + ox, y + oy, 1.80), (x + ox * 1.1, y + oy, 1.80 + h * 0.5), (x + ox * 0.3 + random.uniform(-0.05, 0.05), y, 1.80 + h)], 0.066, FLAME, radii=[0.7, 1.0, 0.03])
# Velas, ossos e armas largadas
for _ in range(20):
    a, r = random.uniform(0, math.tau), random.uniform(1.25, 2.1)
    x, y = math.cos(a) * r, math.sin(a) * r
    if y < -0.9 and abs(x) < 0.9:
        continue
    k = random.uniform(0.07, 0.24)
    lathe([(0.050, 0.0), (0.042, 0.02), (0.038, k), (0.0, k - 0.01)], WAX, steps=14, at=(x, y, 0), wobble=0.012)
    tube([(x, y, k), (x, y, k + 0.035), (x + 0.004, y, k + 0.085)], 0.014, FLAME, radii=[0.6, 1, 0.03])
sword((1.38, -0.55, 0.92), (math.radians(188), math.radians(13), 0.5))
sword((-1.62, -0.35, 0.05), (math.radians(88), 0, math.radians(62)))
for _ in range(120):
    a, r = random.uniform(0, math.tau), abs(random.gauss(0.75, 0.5))
    p = Vector((math.cos(a) * r, math.sin(a) * r, 0.03))
    b = random.uniform(0, math.tau)
    k = random.uniform(0.06, 0.15)
    tube([p, p + Vector((math.cos(b) * k, math.sin(b) * k, random.uniform(0, 0.02)))], 0.004, STRAW, sides=1)

# ---------- luz, câmera e render ----------

def light(kind, at, target, energy, colour, size=1.0, spot=None):
    d = bpy.data.lights.new("l", kind)
    d.energy, d.color = energy, colour
    if kind == "AREA":
        d.size = size
    else:
        d.shadow_soft_size = size
    if spot:
        d.spot_size, d.spot_blend = spot, 0.8
    o = bpy.data.objects.new("l", d)
    o.location = at
    o.rotation_euler = (Vector(target) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(o)


for x, y in TORCH:
    light("POINT", (x * 0.95, y - 0.1, 2.15), (0, 0, 1.5), 190, (1.0, 0.45, 0.14), 0.14)
light("SPOT", (-1.7, -3.4, 4.6), (0, 0, 1.5), 760, (1.0, 0.76, 0.50), 0.35, math.radians(42))   # principal, quente
light("AREA", (2.7, 2.2, 3.6), (0, 0, 1.8), 210, (0.42, 0.60, 1.0), 1.0)                        # contraluz fria
light("AREA", (0.4, -4.2, 1.2), (0, 0, 2.2), 30, (0.95, 0.55, 0.30), 1.6)
scene.world = bpy.data.worlds.new("w")
scene.world.use_nodes = True
scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.010, 0.012, 0.018, 1)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.lens = 62
cam.data.sensor_fit, cam.data.sensor_height = "VERTICAL", 27
cam.location = (0.0, -8.3, 2.45)
cam.rotation_euler = (Vector((0, 0, 1.70)) - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(cam)
scene.camera = cam

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == kind
        scene.cycles.device = "GPU"
        break
    except TypeError:
        continue
scene.cycles.samples = 48 if DRAFT else 200
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.resolution_x, scene.render.resolution_y = 1760, 1050
scene.render.resolution_percentage = 60 if DRAFT else 100
scene.render.image_settings.file_format = "PNG"


def shot(name, show, transparent):
    for g, items in GROUPS.items():
        for o in items:
            # O chão continua mandando sombra e luz para o boneco; só não aparece na imagem dele.
            o.hide_render = g not in show and not (transparent and g == "stage")
            o.visible_camera = g in show
    scene.render.film_transparent = transparent
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.filepath = str(OUT / f"{name}.png")
    bpy.ops.render.render(write_still=True)


FPS, FRAMES, SHUTTER = 24, 15, 0.45
BOX = (0.2, 0.0, 0.8, 1.0)  # recorte dos quadros na imagem inteira: esquerda, base, direita, topo


def swing(t, size, speed, fade):
    """Balanço amortecido, em graus: parte do repouso, chega ao pico depressa e termina parado no último quadro."""
    end = (FRAMES - 1) / FPS
    rest = max(0.0, min(1.0, (end - t) / (end * 0.35)))
    return math.radians(size) * math.exp(-fade * t) * math.sin(math.tau * speed * t) * rest * rest * (3 - 2 * rest) if t > 0 else 0.0


def moves():
    """O golpe, quadro a quadro: o poste cede na base, a cabeça chicoteia e o escudo, a corrente e o pano vêm atrás."""
    bpy.context.view_layer.update()
    pivots = {}
    for name, at, up in (("body", (0, 0.10, 0.12), None), ("head", (0, 0, 2.28), "body"), ("shield", (-0.93, -0.06, 2.10), "body"), ("chain", (0.92, -0.05, 1.97), "body"), ("rag", (0, -0.22, 1.14), "body")):
        e = bpy.data.objects.new(f"pivot-{name}", None)
        e.location = at
        scene.collection.objects.link(e)
        pivots[name] = e
        if up:
            e.parent = pivots[up]
            e.location = Vector(at) - pivots[up].location
        bpy.context.view_layer.update()
        for o in PARTS[name]:
            world = o.matrix_world.copy()
            o.parent = e
            o.matrix_parent_inverse = e.matrix_world.inverted()
            o.matrix_world = world
    scene.render.fps = FPS
    scene.render.use_persistent_data = True  # só o boneco se mexe: o pátio fica na placa de vídeo
    scene.render.use_motion_blur, scene.render.motion_blur_shutter = True, SHUTTER
    scene.render.use_border = scene.render.use_crop_to_border = True
    scene.render.border_min_x, scene.render.border_min_y, scene.render.border_max_x, scene.render.border_max_y = BOX
    scene.render.resolution_percentage = 40 if DRAFT else 70
    scene.cycles.samples = 24 if DRAFT else 90
    for side, s in (("left", 1), ("right", -1)):  # de onde vem o golpe
        for f in range(FRAMES + 1):
            t = f / FPS
            pose = {
                "body": (-swing(t, 9, 2.1, 5.0), s * swing(t, 9, 2.2, 4.6), s * swing(t, 15, 2.6, 5.0)),
                "head": (-swing(t - 0.02, 15, 2.9, 4.4), -s * swing(t - 0.02, 17, 2.7, 4.2), s * swing(t - 0.03, 22, 2.3, 4.6)),
                "shield": (swing(t - 0.02, 34, 1.9, 2.6), -s * swing(t - 0.02, 30, 1.8, 2.4), 0),
                "chain": (swing(t - 0.02, 40, 1.7, 2.0), -s * swing(t - 0.02, 48, 1.7, 2.0), 0),
                "rag": (swing(t - 0.04, 24, 2.0, 3.0), -s * swing(t - 0.04, 20, 1.9, 3.0), 0),
            }
            for name, turn in pose.items():
                pivots[name].rotation_euler = turn
                pivots[name].keyframe_insert("rotation_euler", frame=f + 1)
        for kind in ("whole", "broken"):
            for f in range(1, FRAMES):  # o quadro 0 é o repouso: a página já tem a imagem dele
                if DRAFT and (kind == "broken" or side == "right" or f % 2 == 0):
                    continue
                scene.frame_set(f + 1)
                shot(f"move-{kind}-{side}-{f:02d}", {"always", kind}, True)


OUT.mkdir(parents=True, exist_ok=True)
if MOVES:
    moves()
    sys.exit()
shot("whole", {"always", "whole"}, True)
shot("broken", {"always", "broken"}, True)
shot("stage", {"stage"}, False)
print(f"agora: python ui/modules/dummy/build_art.py {OUT}")
