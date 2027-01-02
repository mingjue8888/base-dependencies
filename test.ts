import path from "node:path";
import dayjs from "./dayjs";
import FileDatabase from "./file-database-plus";

type Person = { id: string; name: string; age: number; createdDate: Date; };


const database = FileDatabase<Person>(path.join(__dirname, "./persons"), p => p.id);

async function main() {
    await database.addIndex("createdDate", ["$.createdDate"], 3);
    await database.addIndex("age", ["$.age"], 1);
    await database.addItems([
        { id: "066a92d8-b5ae-418d-80a6-b21cfe526702", name: "John", age: 10, createdDate: dayjs().subtract(2, "weeks").toDate(), },
        { id: "79aa1649-b92a-4ec9-8224-d81cf89be1b1", name: "Jack", age: 20, createdDate: new Date(), },
        { id: "92dc9bfb-af08-4593-bb8c-18e75cc1575c", name: "Rose", age: 30, createdDate: dayjs().subtract(3, "weeks").toDate(), },
    ]);

    const items = await database.findItemsByIndex(1, 2, "age", "desc");
    console.log(items);
}

main()
    .then(() => console.log("Done"));

