import effect from "@mingjue8888/functional-programming/effect";
import stringify from "json-stringify-pretty-compact";
import fs from "node:fs";
import dayjs from "./dayjs";

const FileDatabase = <T extends object>(file: string) => ({
    getDatabase: () =>
        fs.promises
            .readFile(file, "utf8")
            .catch(() => "{}")
            .then(text => JSON.parse(text, (key, value) =>
                key.endsWith("Date") ? new Date(value) : value) as Record<string, T>),

    setDatabase: (newState: Record<string, T>) =>
        fs.promises
            .writeFile(file,
                stringify(newState, {
                    maxLength: 256,
                    indent: 2,
                    replacer: (key, value) =>  key.endsWith("Date") ? dayjs(value).tz().format() : value
                }),"utf8"),

    getItem: (id: string) =>
        FileDatabase(file)
            .getDatabase()
            .then(stored => stored[id] as T),

    getItems: () =>
        FileDatabase(file)
            .getDatabase()
            .then(stored => Object.values(stored) as T[]),

    exist: (id: string) =>
        FileDatabase(file)
            .getDatabase()
            .then(stored => Reflect.has(stored, id)),

    difference: (ids: string[]) =>
        FileDatabase(file)
            .getDatabase()
            .then(stored => ids.filter(id => !Reflect.has(stored, id))),

    addItem: (value: T, getId: (v: T) => string) =>
        FileDatabase(file)
            .getDatabase()
            .then(effect(stored => stored[getId(value)] = value))
            .then(newState => FileDatabase(file).setDatabase(newState)),

    addItems: (values: T[], getId: (v: T) => string) =>
        FileDatabase(file)
            .getDatabase()
            .then(effect(stored => values.forEach(v => stored[getId(v)] = v)))
            .then(newState => FileDatabase(file).setDatabase(newState)),

    delItem: (id: string) =>
        FileDatabase(file)
            .getDatabase()
            .then(effect(stored => Reflect.deleteProperty(stored, id)))
            .then(newState => FileDatabase(file).setDatabase(newState)),

    delItems: (ids: string[]) =>
        FileDatabase(file)
            .getDatabase()
            .then(effect(stored => ids.forEach(id => Reflect.deleteProperty(stored, id))))
            .then(newState => FileDatabase(file).setDatabase(newState)),

});

export default FileDatabase;