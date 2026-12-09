import React, {useEffect, useState} from 'react';
import Footer from '@theme-original/DocItem/Footer';
import {useDoc} from '@docusaurus/plugin-content-docs/client';
import BrowserOnly from '@docusaurus/BrowserOnly';
import styles from './styles.module.css';

const STORAGE_KEY = 'notes-progress-v1';

function readDone() {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeDone(done) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(done));
  } catch {
    // storage unavailable (private mode, blocked); the checkbox just won't persist
  }
}

function DoneToggle({id}) {
  const [done, setDone] = useState(false);

  useEffect(() => {
    setDone(Boolean(readDone()[id]));
  }, [id]);

  const toggle = (checked) => {
    const all = readDone();
    if (checked) {
      all[id] = Date.now();
    } else {
      delete all[id];
    }
    writeDone(all);
    setDone(checked);
  };

  return (
    <label className={styles.toggle}>
      <input
        type="checkbox"
        checked={done}
        onChange={(e) => toggle(e.target.checked)}
      />
      Mark as done
    </label>
  );
}

export default function FooterWrapper(props) {
  const {metadata} = useDoc();
  return (
    <>
      <BrowserOnly>{() => <DoneToggle id={metadata.id} />}</BrowserOnly>
      <Footer {...props} />
    </>
  );
}
