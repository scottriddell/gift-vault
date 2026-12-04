const stores = ['people', 'gifts'];
let opening;

function openDatabase() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open('giftvault-db', 1);
    request.onupgradeneeded = () => {
      for (const store of stores) request.result.createObjectStore(store, { keyPath: 'id' });
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other GiftVault tabs and reload this page.'));
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => {
        database.close();
        opening = undefined;
      };
      resolve(database);
    };
  }).catch(error => {
    opening = undefined;
    throw error;
  });
  return opening;
}

async function transact(storeNames, mode, operation) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeNames, mode);
    transaction.onabort = () => reject(transaction.error ?? new Error('The storage operation was cancelled.'));
    try {
      const result = operation(transaction);
      transaction.oncomplete = () => resolve(result?.result);
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

export const getAll = store => transact(store, 'readonly', tx => tx.objectStore(store).getAll());
export const put = (store, value) => transact(store, 'readwrite', tx => tx.objectStore(store).put(value));
export const remove = (store, id) => transact(store, 'readwrite', tx => tx.objectStore(store).delete(id));
export { remove as delete };

export function markGiftBought(id) {
  return transact('gifts', 'readwrite', tx => {
    const store = tx.objectStore('gifts');
    const request = store.get(id);
    request.onsuccess = () => {
      const gift = request.result;
      if (gift?.status === 'idea') store.put({ ...gift, status: 'bought' });
    };
    return request;
  });
}

export function clearAndRestore(people, gifts) {
  return transact(stores, 'readwrite', tx => {
    for (const [store, records] of [['people', people], ['gifts', gifts]]) {
      const target = tx.objectStore(store);
      target.clear();
      for (const value of records) target.add(value);
    }
  });
}

export function removePerson(id) {
  return transact(stores, 'readwrite', tx => {
    tx.objectStore('people').delete(id);
    const cursorRequest = tx.objectStore('gifts').openCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) return;
      if (cursor.value.personId === id) {
        cursor.update({ ...cursor.value, personId: null, occasion: 'unallocated' });
      }
      cursor.continue();
    };
  });
}
