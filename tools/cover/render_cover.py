import os
import json
import math
import subprocess
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
SHOTS_DIR = os.path.join(REPO_ROOT, "shots")
os.makedirs(SHOTS_DIR, exist_ok=True)

# Real accepted Life Zoo patterns placed on an illuminated cellular matrix board:
# z031 ("Tideglass Pendulum", ~sol-seed-b), z019 ("Westbound Barge", ~sol-seed-a),
# z018 ("Prism Handoff", ~sol-seed-b), z005 ("Norton's Clock", ~neon-builder-two)
def load_pat(pid):
    return json.load(open(os.path.join(REPO_ROOT, "patterns", f"{pid}.json")))["rows"]

pat_z031 = load_pat("z031")  # 7x5
pat_z019 = load_pat("z019")  # 7x5
pat_z018 = load_pat("z018")  # 7x7
pat_z005 = load_pat("z005")  # 4x4

COLS, ROWS = 21, 15
# Build board state: 0=empty, 1=emerald glow, 2=amber glow, 3=cyan-jade glow
grid = [[0] * COLS for _ in range(ROWS)]


def stamp(rows, x0, y0, kind):
    for r, line in enumerate(rows):
        for c, ch in enumerate(line):
            if ch == "o":
                grid[y0 + r][x0 + c] = kind


stamp(pat_z031, 2, 2, 1)   # top-left: Tideglass Pendulum (emerald)
stamp(pat_z018, 12, 1, 2)  # top-right: Prism Handoff (warm amber)
stamp(pat_z019, 2, 9, 3)   # bottom-left: Westbound Barge (jade teal)
stamp(pat_z005, 13, 10, 1) # bottom-right: Norton's Clock (emerald)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# Cycles Metal GPU
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    has_gpu = False
    for d in prefs.devices:
        if d.type == "METAL":
            d.use = True
            has_gpu = True
        else:
            d.use = False
    scene.cycles.device = "GPU" if has_gpu else "CPU"
except Exception:
    scene.cycles.device = "CPU"

scene.cycles.samples = 144
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8

scene.view_settings.view_transform = "AgX"
try:
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    scene.view_settings.look = "None"
scene.view_settings.exposure = -0.35

scene.render.resolution_x = 1600
scene.render.resolution_y = 1200
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 94


def srgb_to_linear(hex_str):
    h = hex_str.lstrip("#")
    r, g, b = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    def conv(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (conv(r), conv(g), conv(b), 1.0)


def make_mat(name, hex_color, rough=0.4, metal=0.0, coat=0.0, emit_hex=None, emit_str=0.0, bump_s=0.0, bump_str=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = srgb_to_linear(hex_color)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.08
    if emit_hex and emit_str > 0:
        bsdf.inputs["Emission Color"].default_value = srgb_to_linear(emit_hex)
        bsdf.inputs["Emission Strength"].default_value = emit_str
    if bump_s > 0 and bump_str > 0:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = bump_s
        n.inputs["Detail"].default_value = 6.0
        nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
        b = nt.nodes.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = bump_str
        b.inputs["Distance"].default_value = 0.0003
        nt.links.new(n.outputs["Fac"], b.inputs["Height"])
        nt.links.new(b.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


mat_table = make_mat("DarkSlateTable", "#12161B", rough=0.36, metal=0.25, bump_s=180.0, bump_str=0.03)
mat_walnut = make_mat("WalnutCase", "#47301F", rough=0.40, coat=0.25, bump_s=45.0, bump_str=0.05)
mat_grid_chassis = make_mat("DarkAlumGrid", "#1B2128", rough=0.34, metal=0.90, bump_s=300.0, bump_str=0.03)
mat_brass = make_mat("BrassTrim", "#D4A346", rough=0.20, metal=1.0)
mat_off_tile = make_mat("TileOff", "#1F2830", rough=0.24, coat=0.65)
mat_lit_em = make_mat("TileEmerald", "#26C987", rough=0.14, coat=0.90, emit_hex="#28E89A", emit_str=5.2)
mat_lit_amb = make_mat("TileAmber", "#F0A228", rough=0.14, coat=0.90, emit_hex="#FFB332", emit_str=5.6)
mat_lit_jade = make_mat("TileJade", "#1CC6D4", rough=0.14, coat=0.90, emit_hex="#2CE6F2", emit_str=5.2)

MAT_BY_KIND = {0: mat_off_tile, 1: mat_lit_em, 2: mat_lit_amb, 3: mat_lit_jade}


def add_box(name, size, loc, mat, bevel=0.0008):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        m = obj.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = 3
    obj.data.materials.append(mat)
    return obj


# Studio tabletop
add_box("Table", (0.9, 0.8, 0.02), (0, 0, -0.01), mat_table, bevel=0.0)

PITCH = 0.0125  # 12.5mm per cell tile
BOARD_W = COLS * PITCH
BOARD_H = ROWS * PITCH
CASE_T = 0.013

# Dark anodized board matrix plate + walnut outer case + thin brass perimeter inlay
add_box("MatrixPlate", (BOARD_W + 0.006, BOARD_H + 0.006, CASE_T), (0, 0, CASE_T / 2), mat_grid_chassis, bevel=0.0008)
fw = 0.013
fh = 0.0175
add_box("CaseN", (BOARD_W + 2 * fw + 0.006, fw, fh), (0, BOARD_H / 2 + fw / 2 + 0.003, fh / 2), mat_walnut, bevel=0.0014)
add_box("CaseS", (BOARD_W + 2 * fw + 0.006, fw, fh), (0, -BOARD_H / 2 - fw / 2 - 0.003, fh / 2), mat_walnut, bevel=0.0014)
add_box("CaseW", (fw, BOARD_H + 0.006, fh), (-BOARD_W / 2 - fw / 2 - 0.003, 0, fh / 2), mat_walnut, bevel=0.0014)
add_box("CaseE", (fw, BOARD_H + 0.006, fh), (BOARD_W / 2 + fw / 2 + 0.003, 0, fh / 2), mat_walnut, bevel=0.0014)
# Thin brass inner bezel strips
bw = 0.0018
add_box("BrassN", (BOARD_W + 0.006, bw, 0.002), (0, BOARD_H / 2 + 0.003, CASE_T + 0.0012), mat_brass, bevel=0.0002)
add_box("BrassS", (BOARD_W + 0.006, bw, 0.002), (0, -BOARD_H / 2 - 0.003, CASE_T + 0.0012), mat_brass, bevel=0.0002)
add_box("BrassW", (bw, BOARD_H + 0.006, 0.002), (-BOARD_W / 2 - 0.003, 0, CASE_T + 0.0012), mat_brass, bevel=0.0002)
add_box("BrassE", (bw, BOARD_H + 0.006, 0.002), (BOARD_W / 2 + 0.003, 0, CASE_T + 0.0012), mat_brass, bevel=0.0002)

# Batch all 315 physical beveled frosted-glass cellular tiles by material for fast clean Cycles rendering
buckets = {0: [], 1: [], 2: [], 3: []}
for r in range(ROWS):
    for c in range(COLS):
        kind = grid[r][c]
        wx = (c - (COLS - 1) / 2.0) * PITCH
        wy = ((ROWS - 1) / 2.0 - r) * PITCH
        buckets[kind].append((wx, wy))

for kind, coords in buckets.items():
    if not coords:
        continue
    bm = bmesh.new()
    s_bot = PITCH * 0.43
    s_top = PITCH * 0.37
    h_tile = 0.0052 if kind > 0 else 0.0026
    z0 = CASE_T
    z1 = CASE_T + h_tile
    for (wx, wy) in coords:
        vb = [
            bm.verts.new((wx - s_bot, wy - s_bot, z0)),
            bm.verts.new((wx + s_bot, wy - s_bot, z0)),
            bm.verts.new((wx + s_bot, wy + s_bot, z0)),
            bm.verts.new((wx - s_bot, wy + s_bot, z0)),
        ]
        vt = [
            bm.verts.new((wx - s_top, wy - s_top, z1)),
            bm.verts.new((wx + s_top, wy - s_top, z1)),
            bm.verts.new((wx + s_top, wy + s_top, z1)),
            bm.verts.new((wx - s_top, wy + s_top, z1)),
        ]
        bm.faces.new((vt[0], vt[1], vt[2], vt[3]))
        bm.faces.new((vb[3], vb[2], vb[1], vb[0]))
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((vb[k], vb[kn], vt[kn], vt[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"Tiles_{kind}")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f"Tiles_{kind}", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(MAT_BY_KIND[kind])

# Atmospheric dark studio lighting so the backlit living cells radiate glow onto neighboring dark tiles & walnut frame!
world = bpy.data.worlds.new("LifeWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = srgb_to_linear("#090D12")
bg.inputs["Strength"].default_value = 0.14


def add_area_light(name, loc, target, energy, sx, sy, color):
    ld = bpy.data.lights.new(name, type="AREA")
    ld.energy = energy
    ld.shape = "RECTANGLE"
    ld.size = sx
    ld.size_y = sy
    ld.color = color
    lo = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(lo)
    lo.location = loc
    lo.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return lo


add_area_light("RimCool", (-0.30, 0.25, 0.24), (0, 0, 0.015), 5.5, 0.40, 0.18, (0.76, 0.88, 1.0))
add_area_light("KeyWarm", (0.28, -0.26, 0.28), (0, 0, 0.015), 4.2, 0.36, 0.22, (1.0, 0.90, 0.78))

cam_data = bpy.data.cameras.new("ZooCam")
cam_data.lens = 64.0
cam_data.dof.use_dof = True
cam_data.dof.aperture_fstop = 8.0
cam_obj = bpy.data.objects.new("ZooCam", cam_data)
bpy.context.collection.objects.link(cam_obj)
scene.camera = cam_obj

cam_pos = Vector((0.068, -0.295, 0.265))
cam_target = Vector((0.0, 0.0, 0.014))
cam_obj.location = cam_pos
cam_obj.rotation_euler = (cam_target - cam_pos).to_track_quat("-Z", "Y").to_euler()
cam_data.dof.focus_distance = (cam_target - cam_pos).length

blend_path = os.path.join(SCRIPT_DIR, "cover.blend")
bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)

cover_path = os.path.join(SHOTS_DIR, "cover.jpg")
scene.render.filepath = cover_path
bpy.ops.render.render(write_still=True)

small_path = os.path.join(SHOTS_DIR, "cover-small.jpg")
subprocess.run(["sips", "-z", "600", "800", "-s", "format", "jpeg", "-s", "formatOptions", "90", cover_path, "--out", small_path], check=True)
print(f"Rendered {cover_path} and {small_path}")
