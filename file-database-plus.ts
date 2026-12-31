import asyncEffect from "@mingjue8888/functional-programming/async-effect";
import effect from "@mingjue8888/functional-programming/effect";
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

const toSortedKey = <T extends object>(
    compoundIndexes: string[],
    item: T,
    getId: <T extends object>(item: T) => Id
) =>
    ob
        .toBufferKey(new Function("$", "getId", "dayjs", `return [${[...compoundIndexes, getId(item)].join(",")}]`)(item, getId, dayjs))
        .toString("hex");

const FileDatabase = <T extends object>(folder: string, getId: <T extends object>(item: T) => Id) => ({
    assertDatabase: () =>
        fs.promises
            .mkdir(folder, { recursive: true }),

    getIndexes: (): Promise<Indexes> =>
        FileDatabase(folder, getId)
            .assertDatabase()
            .then(() => path.join(folder, `./indexes.json`))
            .then(file =>
                fs.promises
                    .readFile(file, "utf8")
                    .catch(() => "{}")
                    .then(text => JSON.parse(text) as Indexes))
            .then(indexes =>
                Reflect.has(indexes, "id") ? Promise.resolve(indexes) :
                    FileDatabase(folder, getId)
                        .addIndex("id", [], 1)
                        .then(() => FileDatabase(folder, getId).getIndexes())),

    setIndexes: (newState: Indexes) =>
        FileDatabase(folder, getId)
            .assertDatabase()
            .then(() => path.join(folder, `./indexes.json`))
            .then(file => fs.promises
                .writeFile(file, stringify(newState, { maxLength: 256, indent: 2}), "utf8")),

    addIndex: (name: IndexName, compoundIndexes: string[], version: number) =>
        FileDatabase(folder, getId)
            .getIndexes()
            .then(indexes => indexes[name]?.version < version
                ? Promise.resolve({ file: path.join(folder, `./index_${name}.json`), compoundIndexes, version } as Index)
                    .then(effect(index => indexes[name] = index))
                    .then(asyncEffect(() => FileDatabase(folder, getId).setIndexes(indexes)))
                    .then(index => FileDatabase(folder, getId).refreshIndex(index))
                    .then(() => Promise.resolve())
                : Promise.resolve()),

    getIndex: (name: IndexName) =>
        FileDatabase(folder, getId)
            .getIndexes()
            .then(indexes => indexes[name]),

    delIndex: (name: IndexName) =>
        FileDatabase(folder, getId)
            .getIndexes()
            .then(effect(indexes => fs.rmSync(indexes[name].file)))
            .then(effect(indexes => Reflect.deleteProperty(indexes, name)))
            .then(indexes => FileDatabase(folder, getId).setIndexes(indexes)),

    getIndexData: (idx: Index) =>
        fs.promises
            .readFile(idx.file, "utf8")
            .catch(() => "{}")
            .then(text => JSON.parse(text) as IndexData),

    setIndexData: (idx: Index, items: T[]) =>
        FileDatabase(folder, getId)
            .getIndexData(idx)
            .then(effect(indexData =>
                items.forEach(item => indexData[toSortedKey(idx.compoundIndexes, item, getId)] = getId(item))))
            .then(indexData => fs.promises
                .writeFile(idx.file, stringify(indexData, { maxLength: 256, indent: 2}), "utf8")),

    refreshIndex: (idx: Index) =>
        fs.promises
            .readdir(folder, { withFileTypes: true })
            .then(files => files
                .filter(file => file.isFile() && file.name.startsWith("data_"))
                .map(file => file.name
                    .replace("data_", "")
                    .replace(".json", "")))
            .then(ids => lodash
                .chunk(ids, 1024)
                .map(ids2 =>
                    Promise.all(ids2.map(id => FileDatabase(folder, getId).getItem(id)))
                        .then(items => FileDatabase(folder, getId).setIndexData(idx, items)))),

    addItems: (items: T[]) =>
        FileDatabase(folder, getId)
            .assertDatabase()
            .then(() => items.map(item =>
                fs.promises
                    .writeFile(path.join(folder, `data_${getId(item)}.json`),
                        JSON.stringify(item,
                            (key, value) =>
                                key.endsWith("Date") ? dayjs(value).tz().format() : value, 2), "utf8"))
            )
            .then(ps => Promise.all(ps))
            .then(() => FileDatabase(folder, getId)
                .getIndexes()
                .then(indexes => Object.values(indexes)
                        .map(index => FileDatabase(folder, getId).setIndexData(index, items))))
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
                    .then(indexData => Object.values(indexData).some(x => x === id))),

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

    findItems: (page: number, size: number) =>
        FileDatabase(folder, getId)
            .findItemsByIndex(page, size, "id"),

    findItemsByIndex: (page: number, size: number, name: IndexName) =>
        FileDatabase(folder, getId)
            .getIndex(name)
            .then(index =>
                FileDatabase(folder, getId)
                    .getIndexData(index)
                    .then(indexData => Object.values(indexData))
                    .then(ids => lodash.chunk(ids, size)[page - 1])
                    .then(ids => ids.map(id => FileDatabase(folder, getId).getItem(id)))
                    .then(ps => Promise.all(ps) as Promise<T[]>)),
});

export default FileDatabase;