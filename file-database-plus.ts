import asyncEffect from "@mingjue8888/functional-programming/async-effect";
import effect from "@mingjue8888/functional-programming/effect";
import tryCatch from "@mingjue8888/functional-programming/either";
import lodash from "@mingjue8888/functional-programming/lodash";
import stringify from "json-stringify-pretty-compact";
import fs from "node:fs";
import path from "node:path";
import * as ob from "ordered-binary";
import dayjs from "./dayjs";

type SortedKey =
    string;

type Id =
    string;

type IndexName =
    string;

type IndexData =
    Record<SortedKey, Id>;

type Index =
    { file: string; compoundIndexes: string[]; version: number };

type Indexes =
    Record<IndexName, Index>;

const defaultIndexes = (folder: string): Indexes => ({
   ["id"]: { file: path.join(folder, `./idx_id.json`), compoundIndexes: ["getId($)"], version: 1 },
});

export const toSortedKey = <T extends object>(
    compoundIndexes: string[],
    $: T,
    getId: ($: T) => Id
) =>
    tryCatch(() => compoundIndexes.at(-1) === "getId($)" ? compoundIndexes : [...compoundIndexes, "getId($)"])
        .map(compoundIdxes => compoundIdxes.map(s => s.endsWith("Date") ? `dayjs(${s}).toDate().getTime()` : s))
        .map(compoundIdxes => compoundIdxes.join(","))
        .map(csv => `return ob.toBufferKey([${csv}]).toString("hex")`)
        .map(fnBody => new Function("ob", "$", "getId", "dayjs", fnBody)(ob, $, getId, dayjs))
        .get();

const FileDatabase = <T extends object>(folder: string, getId: (item: T) => Id) => ({
    assertFolder: () =>
        tryCatch(() => {
            fs.mkdirSync(folder, { recursive: true });
        }),

    assertIndexes: () =>
        FileDatabase(folder, getId)
            .assertFolder()
            .map(() => path.join(folder, `./idxes.json`))
            .map(file => fs.readFileSync(file, "utf8"))
            .map(text => JSON.parse(text) as Indexes)
            .orElse(() => tryCatch(() => defaultIndexes(folder))
                .map(effect(indexes => FileDatabase(folder, getId).setIndexes(indexes)))
                .get()),

    assertDatabase: () => Promise.resolve(
        FileDatabase(folder, getId)
            .assertIndexes()
            .get()
    ),

    setIndexes: (newState: Indexes) =>
        FileDatabase(folder, getId)
            .assertFolder()
            .map(() => fs.writeFileSync(
                path.join(folder, `./idxes.json`), stringify(newState, { maxLength: 128, indent: 2}), "utf8")),

    addIndex: (name: IndexName, compoundIndexes: string[], version: number) =>
        FileDatabase(folder, getId)
            .assertDatabase()
            .then(indexes => (indexes[name]?.version ?? 0) < version
                ? Promise.resolve({ file: path.join(folder, `./idx_${name}.json`), compoundIndexes, version } as Index)
                    .then(effect(index => indexes[name] = index))
                    .then(asyncEffect(() => FileDatabase(folder, getId).setIndexes(indexes)))
                    .then(index => FileDatabase(folder, getId).refreshIndex(index))
                    .then(() => Promise.resolve())
                : Promise.resolve()),

    getIndex: (name: IndexName) =>
        FileDatabase(folder, getId)
            .assertDatabase()
            .then(indexes => indexes[name]),

    delIndex: (name: IndexName) =>
        FileDatabase(folder, getId)
            .assertDatabase()
            .then(effect(indexes => fs.rmSync(indexes[name].file)))
            .then(effect(indexes => Reflect.deleteProperty(indexes, name)))
            .then(indexes => FileDatabase(folder, getId).setIndexes(indexes)),

    getIndexData: (idx: Index) =>
        tryCatch(() => fs.readFileSync(idx.file, "utf8"))
            .orElse(() => "{}")
            .map(text => JSON.parse(text) as IndexData),

    setIndexData: (idx: Index, items: T[]) =>
        FileDatabase(folder, getId)
            .getIndexData(idx)
            .map(effect(indexData =>
                Object.entries(indexData)
                    .forEach(([key, val]) =>
                        items.some(item => getId(item) === val) && Reflect.deleteProperty(indexData, key))))
            .map(effect(indexData =>
                items.forEach(item => indexData[toSortedKey(idx.compoundIndexes, item, getId)] = getId(item))))
            .map(indexData => Object.fromEntries(
                Object
                    .keys(indexData)
                    .sort()
                    .map(key => [key, indexData[key]])))
            .map(indexData => fs
                .writeFileSync(idx.file, stringify(indexData, { maxLength: 256, indent: 2}), "utf8")),

    refreshIndex: (idx: Index) =>
        fs.promises
            .readdir(folder, { withFileTypes: true })
            .then(files => files
                .filter(file => file.isFile() && file.name.startsWith("data_"))
                .map(file => file.name
                    .replace("data_", "")
                    .replace(".json", "")))
            .then(ids => lodash.chunk(ids, 1024)
                .map(group =>
                    Promise.all(group.map(id => FileDatabase(folder, getId).getItem(id)))
                        .then(items =>
                            FileDatabase(folder, getId)
                                .setIndexData(idx, items)))),

    addItems: (items: T[]) =>
        FileDatabase(folder, getId)
            .assertDatabase()
            .then(indexes => Object.values(indexes))
            .then(indexes => indexes.map(idx =>
                FileDatabase(folder, getId)
                    .setIndexData(idx, items)
                    .toPromise()))
            .then(ps => Promise.all(ps))
            .then(() => items.map(item =>
                fs.promises
                    .writeFile(path.join(folder, `data_${getId(item)}.json`),
                        JSON.stringify(item,
                            (key, value) =>
                                key.endsWith("Date") ? dayjs(value).tz().format() : value, 2), "utf8"))
            )
            .then(ps => Promise.all(ps).then(() => {})),

    addItem: (item: T) =>
        FileDatabase(folder, getId)
            .addItems([item]),

    exist: (id: Id) =>
        FileDatabase(folder, getId)
            .getIndex("id")
            .then(index =>
                FileDatabase(folder, getId)
                    .getIndexData(index)
                    .map(indexData => Object.values(indexData).some(x => x === id))
                    .getOrElse(() => false)),

    getItem: (id: Id) =>
        FileDatabase(folder, getId)
            .assertDatabase()
            .then(() => path.join(folder, `data_${id}.json`))
            .then(file =>
                fs.promises
                    .readFile(file, "utf8")
                    .catch(() => "{}")
                    .then(text => JSON.parse(text, (key, value) =>
                        key.endsWith("Date") ? new Date(value) : value) as T)),

    findItems: (page: number, size: number, sort: "asc" | "desc") =>
        FileDatabase(folder, getId)
            .findItemsByIndex(page, size, "id", sort),

    findItemsByIndex: (page: number, size: number, name: IndexName, sort: "asc" | "desc") =>
        FileDatabase(folder, getId)
            .getIndex(name)
            .then(index =>
                FileDatabase(folder, getId)
                    .getIndexData(index)
                    .map(indexData => Object.values(indexData))
                    .map(ids => sort === "asc" ? ids : ids.reverse())
                    .get())
            .then(ids => lodash.chunk(ids, size)[page - 1])
            .then(group => group.map(id => FileDatabase(folder, getId).getItem(id)))
            .then(ps => Promise.all(ps) as Promise<T[]>),
});

export default FileDatabase;