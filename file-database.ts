import stringify from "json-stringify-pretty-compact";
import fs from "node:fs";
import dayjs from "./dayjs";

export const FileDatabase = <T extends object>(file: string) => ({
    getSource: () =>
        fs.promises
            .readFile(file, "utf8")
            .catch(() => "{}")
            .then(text => JSON.parse(text, (key, value) =>
                key.endsWith("Date") ? new Date(value) : value) as Record<string, T>),

    getItems: () =>
        FileDatabase(file)
            .getSource()
            .then(source => Object.values(source) as T[]),

    exist: (id: string) =>
        FileDatabase(file)
            .getSource()
            .then(source => Reflect.has(source, id)),

    coverSource: (source: Record<string, T>) =>
        fs.promises
            .writeFile(file,
                stringify(source, {
                    maxLength: 256,
                    indent: 2,
                    replacer: (key, value) =>  key.endsWith("Date") ? dayjs(value).tz().format() : value
                }),"utf8"),

    addItem: (value: T, getId: (v: T) => string) =>
        FileDatabase(file)
            .getSource()
            .then(stored => (stored[getId(value)] = value, stored))
            .then(newState => FileDatabase(file).coverSource(newState)),

    addItems: (values: T[], getId: (v: T) => string) =>
        FileDatabase(file)
            .getSource()
            .then(stored => (values.forEach(v => stored[getId(v)] = v), stored))
            .then(newState => FileDatabase(file).coverSource(newState)),

    delItem: (id: string) =>
        FileDatabase(file)
            .getSource()
            .then(stored => (Reflect.deleteProperty(stored, id), stored))
            .then(newState => FileDatabase(file).coverSource(newState)),

    delItems: (ids: string[]) =>
        FileDatabase(file)
            .getSource()
            .then(stored => (ids.forEach(id => Reflect.deleteProperty(stored, id)), stored))
            .then(newState => FileDatabase(file).coverSource(newState)),

    difference: (ids: string[]) =>
        FileDatabase(file)
            .getSource()
            .then(stored => ids.filter(id => !Reflect.has(stored, id))),
});