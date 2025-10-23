(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-TEXT-ID u101)
(define-constant ERR-INVALID-HASH u102)
(define-constant ERR-INVALID-CONTENT u103)
(define-constant ERR-INVALID-NOTES u104)
(define-constant ERR-SUBMISSION-EXISTS u105)
(define-constant ERR-TEXT-NOT-FOUND u106)
(define-constant ERR-INVALID-VERSION u107)
(define-constant ERR-INVALID-TIMESTAMP u108)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u109)
(define-constant ERR-INVALID-SUBMISSION-ID u110)

(define-data-var next-submission-id uint u0)
(define-data-var authority-contract (optional principal) none)
(define-data-var max-submissions uint u10000)

(define-map Submissions
  { submission-id: uint }
  {
    text-id: uint,
    translator: principal,
    translation-hash: (buff 32),
    content: (string-utf8 1000),
    notes: (string-utf8 500),
    timestamp: uint,
    version: uint,
    status: (string-utf8 20)
  }
)

(define-map SubmissionsByText
  { text-id: uint, translator: principal }
  { submission-id: uint }
)

(define-map SubmissionVersions
  { text-id: uint, translator: principal }
  { latest-version: uint }
)

(define-read-only (get-submission (submission-id uint))
  (map-get? Submissions { submission-id: submission-id })
)

(define-read-only (get-submission-by-text (text-id uint) (translator principal))
  (map-get? SubmissionsByText { text-id: text-id, translator: translator })
)

(define-read-only (get-latest-version (text-id uint) (translator principal))
  (default-to u0 (get latest-version (map-get? SubmissionVersions { text-id: text-id, translator: translator })))
)

(define-read-only (get-submission-count)
  (var-get next-submission-id)
)

(define-private (validate-text-id (text-id uint))
  (if (> text-id u0)
      (ok true)
      (err ERR-INVALID-TEXT-ID))
)

(define-private (validate-hash (hash (buff 32)))
  (if (> (len hash) u0)
      (ok true)
      (err ERR-INVALID-HASH))
)

(define-private (validate-content (content (string-utf8 1000)))
  (if (and (> (len content) u0) (<= (len content) u1000))
      (ok true)
      (err ERR-INVALID-CONTENT))
)

(define-private (validate-notes (notes (string-utf8 500)))
  (if (<= (len notes) u500)
      (ok true)
      (err ERR-INVALID-NOTES))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-submissions (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-SUBMISSION-ID))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-submissions new-max)
    (ok true)
  )
)

(define-public (submit-translation (text-id uint) (translation-hash (buff 32)) (content (string-utf8 1000)) (notes (string-utf8 500)))
  (let (
        (submission-id (var-get next-submission-id))
        (current-max (var-get max-submissions))
        (latest-version (get-latest-version text-id tx-sender))
        (new-version (+ latest-version u1))
      )
    (asserts! (< submission-id current-max) (err ERR-INVALID-SUBMISSION-ID))
    (try! (validate-text-id text-id))
    (try! (validate-hash translation-hash))
    (try! (validate-content content))
    (try! (validate-notes notes))
    (try! (validate-timestamp block-height))
    (asserts! (is-none (map-get? SubmissionsByText { text-id: text-id, translator: tx-sender })) (err ERR-SUBMISSION-EXISTS))
    (map-set Submissions
      { submission-id: submission-id }
      {
        text-id: text-id,
        translator: tx-sender,
        translation-hash: translation-hash,
        content: content,
        notes: notes,
        timestamp: block-height,
        version: new-version,
        status: "pending"
      }
    )
    (map-set SubmissionsByText
      { text-id: text-id, translator: tx-sender }
      { submission-id: submission-id }
    )
    (map-set SubmissionVersions
      { text-id: text-id, translator: tx-sender }
      { latest-version: new-version }
    )
    (var-set next-submission-id (+ submission-id u1))
    (print { event: "translation-submitted", id: submission-id, text-id: text-id, translator: tx-sender })
    (ok submission-id)
  )
)

(define-public (update-translation (submission-id uint) (translation-hash (buff 32)) (content (string-utf8 1000)) (notes (string-utf8 500)))
  (let (
        (submission (map-get? Submissions { submission-id: submission-id }))
        (text-id (get text-id (unwrap! submission (err ERR-INVALID-SUBMISSION-ID))))
        (latest-version (get-latest-version text-id tx-sender))
        (new-version (+ latest-version u1))
      )
    (asserts! (is-eq (get translator submission) tx-sender) (err ERR-NOT-AUTHORIZED))
    (try! (validate-hash translation-hash))
    (try! (validate-content content))
    (try! (validate-notes notes))
    (try! (validate-timestamp block-height))
    (map-set Submissions
      { submission-id: submission-id }
      {
        text-id: text-id,
        translator: tx-sender,
        translation-hash: translation-hash,
        content: content,
        notes: notes,
        timestamp: block-height,
        version: new-version,
        status: "pending"
      }
    )
    (map-set SubmissionVersions
      { text-id: text-id, translator: tx-sender }
      { latest-version: new-version }
    )
    (print { event: "translation-updated", id: submission-id, text-id: text-id, version: new-version })
    (ok true)
  )
)