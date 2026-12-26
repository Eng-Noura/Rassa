// Starts the 2D / 1D nests of a project from a clean slate.
//
// For the chosen project(s) it deletes the saved 2D and 1D nests (NestingWorkspace, with everything in them) and the
// who-is-looking markers (NestingPresence). The Part List stays. With --parts it also deletes every drawing (and so every
// part) of the project. Projects, customers and users are NOT touched.
//
// Safe by default: without --yes it only COUNTS what would be deleted.
//
//   npx tsx prisma/seed/reset-nest-data.ts --project=NEST-20261209-090317            # preview, one project (number or id)
//   npx tsx prisma/seed/reset-nest-data.ts --project=NEST-20261209-090317 --yes      # really do it
//   npx tsx prisma/seed/reset-nest-data.ts --all --yes                               # every project
//   npx tsx prisma/seed/reset-nest-data.ts --project=<number> --parts --yes          # also wipe the whole Part List of it
//

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const flag = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const really = flag("yes");
  const wholeList = flag("parts");
  const target = arg("project");
  if (!target && !flag("all")) {
    console.error("Say which project: --project=<number or id>  (or --all). Add --yes to really delete.");
    process.exitCode = 1;
    return;
  }

  const projects = await prisma.project.findMany({
    where: target ? { OR: [{ id: target }, { number: target }] } : {},
    select: { id: true, number: true, name: true },
  });
  if (!projects.length) { console.error(`Project "${target}" not found - nothing changed.`); process.exitCode = 1; return; }

  for (const p of projects) {
    const [workspaces, parts, drawings] = await Promise.all([
      prisma.nestingWorkspace.count({ where: { projectId: p.id } }),
      prisma.takeoffPart.count({ where: { drawing: { projectId: p.id } } }),
      prisma.takeoffDrawing.count({ where: { projectId: p.id } }),
    ]);
    console.log(`${p.number} — ${p.name}: ${workspaces} saved nest(s), ${parts} part(s) in ${drawings} drawing(s)${wholeList ? " (the parts and drawings will go too)" : ""}`);
    if (!really) continue;

    // the nests go first: the database does not let a part be deleted while a nest still refers to it
    await prisma.$transaction([
      prisma.nestingWorkspace.deleteMany({ where: { projectId: p.id } }),
      prisma.nestingPresence.deleteMany({ where: { projectId: p.id } }),
      ...(wholeList ? [prisma.takeoffDrawing.deleteMany({ where: { projectId: p.id } })] : []),
    ]);
    console.log("  done");
  }
  if (!really) console.log("\nPreview only — nothing was deleted. Run again with --yes to do it.");
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
