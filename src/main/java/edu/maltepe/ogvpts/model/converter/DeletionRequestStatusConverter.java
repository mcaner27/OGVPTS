package edu.maltepe.ogvpts.model.converter;

import edu.maltepe.ogvpts.model.enums.DeletionRequestStatus;
import jakarta.persistence.Converter;

@Converter(autoApply = true)
public class DeletionRequestStatusConverter extends LowercaseEnumConverter<DeletionRequestStatus> {
    public DeletionRequestStatusConverter() {
        super(DeletionRequestStatus.class);
    }
}
