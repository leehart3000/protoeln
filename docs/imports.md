# Imports

Published records can be imported into ProtoELN, such as the write-ups of an open lab notebook
on Zenodo. Each import goes into a project and notebook of its own, with an entry for each
record. protoeln.org's demo imports Rachel Harding's huntingtin notebook this way.

An import's data isn't part of ProtoELN, so it isn't kept in this repository: each site keeps
its own import folders alongside it (for protoeln.org, in `../protoeln_resources/imports/`).
This repository has the tools: the import command, a check, and a converter for Word files.

## An import folder

- `plan.json`: the project and notebook (with credit for the data: its source, licence and how
  to cite it), and each record's `id`, title, kind, tags, address, DOI, authors, publication
  date, licence and citation, copied from the record's page, and what the import changed
  (licences such as CC BY 4.0 ask for any changes to be stated).
- `content/ID.json`: each record's write-up, in ProtoELN's content format (protoeln-doc/1).
- `files/`: the images the write-ups show, and the other files they offer for download, each
  named by its SHA-256 and listed in `files/files.json` with its type and name (and an image's
  size in pixels). Images can be `.png`, `.jpg`, `.gif` or `.webp`; downloads can be
  spreadsheets (`.xlsx`, `.xls` or `.csv`), PDFs (`.pdf`), Word documents (`.docx`) or
  ChemDraw files (`.cdx` or `.cdxml`). Office files with macros, and files over 25 MB, are
  refused.

## Credit

The person who runs an import is shown on each entry's page, as "Imported by". No account is made
in anyone else's name. Lists of entries name the original authors, and say "Imported" under the
entry's title, apart from its status (it's a draft here, as its owner can edit it). Each entry
credits the record's original authors by name, with a link to the record, its DOI, publication
date, licence, citation, and what was changed. A project of imported records should also say that
it isn't connected with, or endorsed by, the authors (as CC BY 4.0 asks). Each entry gets a first
version, noting where it was imported from.

## Adding a record from a Word file

1. Download the record's Word file.
2. Convert it, from the `backend` folder (needs [pandoc](https://pandoc.org) 3, LibreOffice,
   Poppler's `pdftoppm` and Python's Pillow):

   ```sh
   python3 tools/docx_to_protoeln.py RECORD.docx https://zenodo.org/records/ID FOLDER/files > FOLDER/content/ID.json
   ```

   If the record also has other files (such as spreadsheets or PDFs), add `--attach` and their
   paths at the end of the command (before `>`): they're kept unchanged and offered for
   download under a heading "Files" at the end of the write-up.

   The converter's notes say what it keeps and what it can't. Pictures in old Windows formats
   (EMF) are drawn as JPEG or PNG, with Word's cropping applied. Merged table cells stay merged.

3. Describe each image in the content (`alt`), and add a caption if something in the original
   can't be shown.
4. Add the record's details to `plan.json`, from its page.
5. Check the folder (below).

## Adding pages from a LabArchives export

LabArchives notebooks can be exported as an offline HTML version: a folder with a page per
numbered HTML file (`1.html`, `2.html` …) and the attached files in `attachments/original`.
Each page becomes a record, named by the page's name (such as DMK171-1).

1. Unzip the export.
2. Convert all its pages, from the `backend` folder (needs pandoc 3 and Python's Pillow):

   ```sh
   python3 tools/labarchives_to_protoeln.py EXPORT FOLDER --alt FOLDER/alt.json > pages.json
   ```

   Each page's parts are kept in order. Attached pictures are shown, and other attached files
   (PDFs, Word, ChemDraw and spreadsheets) are offered for download, unchanged, under a
   heading "Files" when they follow text. Coloured text (other than black or grey) and
   highlighted text is highlighted, as the content format has no colours.

3. Describe each picture in `FOLDER/alt.json`, by its file name in `attachments/original`
   (such as `"3-DMK171-1.jpg": "Reaction scheme: …"`), and convert again. The converter lists
   the pictures that have no description yet.
4. Add the project, notebook and records to `plan.json`, using the page list in `pages.json`.
   An export's pages share one address (its DOI), so give each record the address followed by
   the page's name (such as `https://doi.org/DOI#DMK171-1`), so that each is imported once.
5. Check the folder (below).

## Checking

The check reads the folder without connecting to any database. It finds content that isn't in
the content format, files that are missing, don't match their names, aren't an allowed type,
are too big or are Office files with macros, and images with no description:

```sh
pnpm --dir backend check-import FOLDER
```

## Importing

The importer must have signed in to the site before, and the site's file store must be set up
(the `PROTOELN_FILES_` settings) for records with images. `--into` repeats the database's name
from the settings, so an import never goes into the wrong database. The import checks the
folder first, and stops if anything is wrong. It writes to the database directly, so it works
while the site is read-only. Running it again adds only the records not imported yet, and
changes nothing already there. Files over 5 MiB are uploaded in parts, and an upload that fails
on the way (a dropped connection, say) is tried again a few times; files already in the store
aren't sent again.

```sh
pnpm --dir backend import-records FOLDER --as YOUR-ORCID-iD --into DATABASE
```

To import into another site's database (such as staging), put that site's settings in a file of
its own, outside the repository, and give its full path:

```sh
PROTOELN_ENV_FILE=/FULL/PATH/TO/.env.staging pnpm --dir backend import-records FOLDER --as YOUR-ORCID-iD --into DATABASE
```
